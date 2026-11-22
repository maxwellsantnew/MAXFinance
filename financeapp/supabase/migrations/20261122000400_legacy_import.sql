-- =============================================================================
-- Importação dos dados da versão antiga (localStorage) em uma única transação.
-- O servidor do app converte e valida os dados; esta função só grava tudo de uma
-- vez (ou nada, se algo falhar) e impede importar duas vezes.
-- =============================================================================

alter table public.profiles add column legacy_imported_at timestamptz;

create or replace function public.import_legacy_rows(p jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.profiles where user_id = auth.uid() and legacy_imported_at is not null
  ) then
    raise exception 'already_imported' using errcode = 'P0001';
  end if;

  insert into public.accounts (id, name, institution, type, opening_balance_cents, opening_date, archived)
  select id, name, institution, type, opening_balance_cents, opening_date, archived
    from jsonb_populate_recordset(null::public.accounts, coalesce(p -> 'accounts', '[]'));

  insert into public.credit_cards (id, name, limit_cents, closing_day, due_day, payment_account_id)
  select id, name, limit_cents, closing_day, due_day, payment_account_id
    from jsonb_populate_recordset(null::public.credit_cards, coalesce(p -> 'credit_cards', '[]'));

  insert into public.recurring_bills (id, name, amount_cents, due_day, category, account_id, start_month, end_month, active)
  select id, name, amount_cents, due_day, category, account_id, start_month, end_month, active
    from jsonb_populate_recordset(null::public.recurring_bills, coalesce(p -> 'recurring_bills', '[]'));

  insert into public.bill_occurrences (id, recurring_bill_id, month, due_on, amount_cents, status)
  select id, recurring_bill_id, month, due_on, amount_cents, status
    from jsonb_populate_recordset(null::public.bill_occurrences, coalesce(p -> 'bill_occurrences', '[]'));

  insert into public.recurring_incomes (id, name, amount_cents, day, account_id, start_month, end_month, active)
  select id, name, amount_cents, day, account_id, start_month, end_month, active
    from jsonb_populate_recordset(null::public.recurring_incomes, coalesce(p -> 'recurring_incomes', '[]'));

  insert into public.transactions (id, type, amount_cents, description, category, occurred_on, account_id, card_id, invoice_month, payment_method)
  select id, type, amount_cents, description, category, occurred_on, account_id, card_id, invoice_month, payment_method
    from jsonb_populate_recordset(null::public.transactions, coalesce(p -> 'transactions', '[]'));

  update public.profiles
     set legacy_imported_at = now(),
         display_name = coalesce(display_name, nullif(left(btrim(p ->> 'display_name'), 60), ''))
   where user_id = auth.uid();
end;
$$;

revoke execute on function public.import_legacy_rows(jsonb) from public, anon;
grant execute on function public.import_legacy_rows(jsonb) to authenticated;
