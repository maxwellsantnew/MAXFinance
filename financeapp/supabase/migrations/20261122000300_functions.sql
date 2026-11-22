-- =============================================================================
-- Funções, gatilhos e RPCs
--
-- As funções de leitura e as RPCs de negócio são SECURITY INVOKER: rodam com as
-- permissões de quem chama, então o RLS continua valendo e o "usuário" é sempre
-- auth.uid() (nunca um parâmetro, para ninguém consultar dados de outra pessoa).
-- =============================================================================

-- Perfil criado no cadastro -------------------------------------------------------
-- O aceite dos termos NÃO vem daqui (metadados podem ser enviados por qualquer
-- cliente); ele é gravado pelo servidor do app depois de validar o checkbox.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.id,
    nullif(left(btrim(coalesce(
      new.raw_user_meta_data ->> 'display_name',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      ''
    )), 60), '')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Saldo das contas ----------------------------------------------------------------
-- opening_balance_cents é o saldo no INÍCIO de opening_date. Então:
--   saldo(D) = abertura - movimento(antes de opening_date) + movimento(até D)
-- Lançamentos com data anterior à abertura entram no histórico sem contar duas
-- vezes, e qualquer mês fecha: saldo final = saldo inicial + entradas - saídas.
create or replace function public.account_balances(p_as_of date)
returns table (account_id uuid, balance_cents bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with moves as (
    select t.account_id as acc, t.occurred_on,
           case when t.type = 'income' then t.amount_cents else -t.amount_cents end as delta
      from public.transactions t
     where t.account_id is not null
    union all
    select t.transfer_account_id, t.occurred_on, t.amount_cents
      from public.transactions t
     where t.type = 'transfer' and t.transfer_account_id is not null
  )
  select a.id,
         (a.opening_balance_cents
          - coalesce(sum(m.delta) filter (where m.occurred_on < a.opening_date), 0)
          + coalesce(sum(m.delta) filter (where m.occurred_on <= p_as_of), 0))::bigint
    from public.accounts a
    left join moves m on m.acc = a.id
   group by a.id, a.opening_balance_cents, a.opening_date;
$$;

-- Fluxo de caixa das contas em um período (para o resumo do mês) ------------------
create or replace function public.cashflow_totals(p_from date, p_to date)
returns table (
  income_cents bigint,        -- entradas nas contas (sem ajustes)
  expense_cents bigint,       -- gastos pagos com conta (sem ajustes)
  card_payments_cents bigint, -- pagamentos de fatura
  adjustments_cents bigint,   -- ajustes de saldo (positivo ou negativo)
  card_spending_cents bigint  -- compras no cartão no período (por data da compra)
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(sum(amount_cents) filter (
      where type = 'income' and account_id is not null and category <> 'ajuste'), 0)::bigint,
    coalesce(sum(amount_cents) filter (
      where type = 'expense' and account_id is not null and category <> 'ajuste'), 0)::bigint,
    coalesce(sum(amount_cents) filter (
      where type = 'transfer' and card_id is not null), 0)::bigint,
    (coalesce(sum(amount_cents) filter (
       where type = 'income' and account_id is not null and category = 'ajuste'), 0)
     - coalesce(sum(amount_cents) filter (
       where type = 'expense' and account_id is not null and category = 'ajuste'), 0))::bigint,
    (coalesce(sum(amount_cents) filter (where type = 'expense' and card_id is not null), 0)
     - coalesce(sum(amount_cents) filter (where type = 'income' and card_id is not null), 0))::bigint
  from public.transactions
  where occurred_on between p_from and p_to;
$$;

-- Gastos agrupados (categoria, dia, forma de pagamento) para os gráficos ----------
create or replace function public.expense_breakdown(p_from date, p_to date)
returns table (
  occurred_on date,
  category text,
  payment_method text,
  on_card boolean,
  total_cents bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.occurred_on, t.category::text, t.payment_method, t.card_id is not null,
         sum(t.amount_cents)::bigint
    from public.transactions t
   where t.type = 'expense' and t.category <> 'ajuste'
     and t.occurred_on between p_from and p_to
   group by 1, 2, 3, 4;
$$;

-- Entradas e gastos por mês (gráfico de tendência) --------------------------------
create or replace function public.monthly_totals(p_from date, p_to date)
returns table (month text, income_cents bigint, expense_cents bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select to_char(t.occurred_on, 'YYYY-MM'),
         coalesce(sum(t.amount_cents) filter (
           where t.type = 'income' and t.account_id is not null and t.category <> 'ajuste'), 0)::bigint,
         coalesce(sum(t.amount_cents) filter (
           where t.type = 'expense' and t.category <> 'ajuste'), 0)::bigint
    from public.transactions t
   where t.occurred_on between p_from and p_to
   group by 1;
$$;

-- Totais por fatura de cartão -----------------------------------------------------
create or replace function public.card_invoice_totals(p_card_id uuid default null)
returns table (
  card_id uuid,
  invoice_month text,
  charges_cents bigint,  -- compras
  credits_cents bigint,  -- estornos
  payments_cents bigint  -- pagamentos
)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.card_id, t.invoice_month::text,
         coalesce(sum(t.amount_cents) filter (where t.type = 'expense'), 0)::bigint,
         coalesce(sum(t.amount_cents) filter (where t.type = 'income'), 0)::bigint,
         coalesce(sum(t.amount_cents) filter (where t.type = 'transfer'), 0)::bigint
    from public.transactions t
   where t.card_id is not null
     and (p_card_id is null or t.card_id = p_card_id)
   group by t.card_id, t.invoice_month;
$$;

-- Pagar / desfazer pagamento de conta fixa (atômico) ------------------------------
create or replace function public.pay_bill_occurrence(
  p_occurrence_id uuid,
  p_paid_on date,
  p_account_id uuid default null,
  p_card_id uuid default null,
  p_invoice_month text default null,
  p_amount_cents bigint default null,
  p_payment_method text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  occ public.bill_occurrences;
  bill public.recurring_bills;
  tx_id uuid;
begin
  select * into occ from public.bill_occurrences where id = p_occurrence_id for update;
  if not found then
    raise exception 'occurrence_not_found' using errcode = 'P0002';
  end if;
  if occ.status = 'paid' then
    raise exception 'already_paid' using errcode = 'P0001';
  end if;
  select * into bill from public.recurring_bills where id = occ.recurring_bill_id;

  insert into public.transactions (
    type, amount_cents, description, category, occurred_on,
    account_id, card_id, invoice_month, bill_occurrence_id, payment_method
  ) values (
    'expense', coalesce(p_amount_cents, occ.amount_cents), bill.name, bill.category, p_paid_on,
    p_account_id, p_card_id, p_invoice_month, occ.id, p_payment_method
  )
  returning id into tx_id;

  update public.bill_occurrences
     set status = 'paid',
         paid_transaction_id = tx_id,
         amount_cents = coalesce(p_amount_cents, occ.amount_cents)
   where id = occ.id;

  return tx_id;
end;
$$;

create or replace function public.unpay_bill_occurrence(p_occurrence_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  occ public.bill_occurrences;
begin
  select * into occ from public.bill_occurrences where id = p_occurrence_id for update;
  if not found then
    raise exception 'occurrence_not_found' using errcode = 'P0002';
  end if;
  if occ.paid_transaction_id is not null then
    delete from public.transactions where id = occ.paid_transaction_id;
  end if;
  update public.bill_occurrences
     set status = 'pending', paid_transaction_id = null
   where id = occ.id;
end;
$$;

-- Receber / desfazer recebimento de renda fixa (atômico) --------------------------
create or replace function public.receive_income_occurrence(
  p_occurrence_id uuid,
  p_received_on date,
  p_account_id uuid,
  p_amount_cents bigint default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  occ public.income_occurrences;
  inc public.recurring_incomes;
  tx_id uuid;
begin
  select * into occ from public.income_occurrences where id = p_occurrence_id for update;
  if not found then
    raise exception 'occurrence_not_found' using errcode = 'P0002';
  end if;
  if occ.status = 'received' then
    raise exception 'already_received' using errcode = 'P0001';
  end if;
  select * into inc from public.recurring_incomes where id = occ.recurring_income_id;

  insert into public.transactions (
    type, amount_cents, description, category, occurred_on, account_id, income_occurrence_id
  ) values (
    'income', coalesce(p_amount_cents, occ.amount_cents), inc.name, inc.category, p_received_on,
    p_account_id, occ.id
  )
  returning id into tx_id;

  update public.income_occurrences
     set status = 'received',
         received_transaction_id = tx_id,
         amount_cents = coalesce(p_amount_cents, occ.amount_cents)
   where id = occ.id;

  return tx_id;
end;
$$;

create or replace function public.unreceive_income_occurrence(p_occurrence_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  occ public.income_occurrences;
begin
  select * into occ from public.income_occurrences where id = p_occurrence_id for update;
  if not found then
    raise exception 'occurrence_not_found' using errcode = 'P0002';
  end if;
  if occ.received_transaction_id is not null then
    delete from public.transactions where id = occ.received_transaction_id;
  end if;
  update public.income_occurrences
     set status = 'pending', received_transaction_id = null
   where id = occ.id;
end;
$$;

-- Mantém ocorrências coerentes quando a transação vinculada muda ------------------
-- Excluir o lançamento de uma conta paga volta a conta para "pendente";
-- editar o valor atualiza o valor da ocorrência.
create or replace function public.sync_occurrence_with_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.bill_occurrence_id is not null then
      update public.bill_occurrences
         set status = 'pending', paid_transaction_id = null
       where id = old.bill_occurrence_id and user_id = old.user_id and status = 'paid'
         and (paid_transaction_id is null or paid_transaction_id = old.id);
    end if;
    if old.income_occurrence_id is not null then
      update public.income_occurrences
         set status = 'pending', received_transaction_id = null
       where id = old.income_occurrence_id and user_id = old.user_id and status = 'received'
         and (received_transaction_id is null or received_transaction_id = old.id);
    end if;
    return old;
  end if;

  if new.amount_cents is distinct from old.amount_cents then
    if new.bill_occurrence_id is not null then
      update public.bill_occurrences set amount_cents = new.amount_cents
       where id = new.bill_occurrence_id and user_id = new.user_id;
    end if;
    if new.income_occurrence_id is not null then
      update public.income_occurrences set amount_cents = new.amount_cents
       where id = new.income_occurrence_id and user_id = new.user_id;
    end if;
  end if;
  return new;
end;
$$;

create trigger sync_occurrences
  after update or delete on public.transactions
  for each row execute function public.sync_occurrence_with_transaction();

-- Limite de uso do FinBot ---------------------------------------------------------
-- Guarda só o horário de cada pergunta (nunca o conteúdo) e apaga o que passou
-- da janela. O advisory lock evita corrida entre requisições simultâneas.
create or replace function public.consume_ai_quota(p_limit int, p_window_seconds int)
returns table (allowed boolean, remaining int, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  used int;
  oldest timestamptz;
  win interval := make_interval(secs => p_window_seconds);
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid_quota' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(uid::text, 42));

  delete from public.ai_usage where user_id = uid and created_at < now() - win;
  select count(*), min(created_at) into used, oldest from public.ai_usage where user_id = uid;

  if used >= p_limit then
    return query select false, 0, oldest + win;
    return;
  end if;

  insert into public.ai_usage (user_id) values (uid);
  return query select true, p_limit - used - 1, coalesce(oldest, now()) + win;
end;
$$;

-- Permissões ----------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;

grant execute on function
  public.account_balances(date),
  public.cashflow_totals(date, date),
  public.expense_breakdown(date, date),
  public.monthly_totals(date, date),
  public.card_invoice_totals(uuid),
  public.pay_bill_occurrence(uuid, date, uuid, uuid, text, bigint, text),
  public.unpay_bill_occurrence(uuid),
  public.receive_income_occurrence(uuid, date, uuid, bigint),
  public.unreceive_income_occurrence(uuid),
  public.consume_ai_quota(int, int)
to authenticated;

-- Funções de gatilho não são chamáveis como RPC.
revoke execute on function public.handle_new_user() from authenticated;
revoke execute on function public.sync_occurrence_with_transaction() from authenticated;
