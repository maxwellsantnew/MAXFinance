-- =============================================================================
-- MAXFinance / FinanceAI — esquema principal
--
-- Regras gerais:
--   * Dinheiro sempre em centavos (bigint). Nunca float.
--   * Datas de negócio são `date` (data local de São Paulo, sem hora).
--   * Meses são texto 'AAAA-MM'.
--   * Toda tabela tem user_id -> auth.users ON DELETE CASCADE, created_at e updated_at.
--   * Referências entre tabelas usam FK composta (id, user_id) para impedir que um
--     usuário aponte para dados de outro (FK não passa pelo RLS).
-- =============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Domínios reutilizados ----------------------------------------------------------
create domain public.month_key as text
  check (value ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

create domain public.money_cents as bigint
  check (value > 0 and value <= 1000000000); -- até R$ 10.000.000,00

create domain public.day_of_month as smallint
  check (value between 1 and 31);

create domain public.category as text
  check (value in (
    'alimentação', 'transporte', 'moradia', 'saúde', 'lazer', 'educação',
    'vestuário', 'investimento', 'receita', 'cartão', 'outros',
    'ajuste', 'transferência', 'fatura'
  ));

-- profiles -----------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 60),
  terms_version text check (char_length(terms_version) <= 20),
  accepted_terms_at timestamptz,
  ai_consent_at timestamptz, -- null = sem consentimento para o FinBot
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- accounts (contas bancárias e carteira) -----------------------------------------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  institution text check (char_length(institution) <= 30),
  type text not null default 'corrente'
    check (type in ('corrente', 'poupanca', 'investimento', 'carteira')),
  -- saldo no início do dia opening_date (pode ser negativo: cheque especial)
  opening_balance_cents bigint not null default 0
    check (opening_balance_cents between -1000000000 and 100000000000),
  opening_date date not null,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index accounts_user_idx on public.accounts (user_id);

-- credit_cards -------------------------------------------------------------------
create table public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  limit_cents bigint not null default 0 check (limit_cents between 0 and 1000000000),
  closing_day public.day_of_month not null,
  due_day public.day_of_month not null,
  payment_account_id uuid,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (payment_account_id, user_id)
    references public.accounts (id, user_id) on delete set null (payment_account_id)
);
create index credit_cards_user_idx on public.credit_cards (user_id);
create index credit_cards_payment_account_idx on public.credit_cards (payment_account_id);

-- recurring_bills (contas fixas) -------------------------------------------------
create table public.recurring_bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  amount_cents public.money_cents not null,
  due_day public.day_of_month not null,
  category public.category not null default 'outros',
  account_id uuid, -- conta padrão para pagamento
  start_month public.month_key not null,
  end_month public.month_key, -- null = sem data para acabar
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (end_month is null or end_month >= start_month),
  foreign key (account_id, user_id)
    references public.accounts (id, user_id) on delete set null (account_id)
);
create index recurring_bills_user_idx on public.recurring_bills (user_id);
create index recurring_bills_account_idx on public.recurring_bills (account_id);

-- recurring_incomes (salário e outras rendas fixas) ------------------------------
create table public.recurring_incomes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  amount_cents public.money_cents not null,
  day public.day_of_month not null,
  category public.category not null default 'receita',
  account_id uuid, -- conta onde a renda costuma cair
  start_month public.month_key not null,
  end_month public.month_key,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (end_month is null or end_month >= start_month),
  foreign key (account_id, user_id)
    references public.accounts (id, user_id) on delete set null (account_id)
);
create index recurring_incomes_user_idx on public.recurring_incomes (user_id);
create index recurring_incomes_account_idx on public.recurring_incomes (account_id);

-- bill_occurrences (uma linha por conta fixa por mês) ----------------------------
create table public.bill_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recurring_bill_id uuid not null,
  month public.month_key not null,
  due_on date not null, -- dia de vencimento já ajustado ao último dia do mês
  amount_cents public.money_cents not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'skipped')),
  paid_transaction_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (recurring_bill_id, month),
  unique (id, user_id),
  check (to_char(due_on, 'YYYY-MM') = month),
  foreign key (recurring_bill_id, user_id)
    references public.recurring_bills (id, user_id) on delete cascade
);
create index bill_occurrences_user_month_idx on public.bill_occurrences (user_id, month);
create index bill_occurrences_pending_idx on public.bill_occurrences (user_id, due_on)
  where status = 'pending';

-- income_occurrences -------------------------------------------------------------
create table public.income_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recurring_income_id uuid not null,
  month public.month_key not null,
  expected_on date not null,
  amount_cents public.money_cents not null,
  status text not null default 'pending' check (status in ('pending', 'received', 'skipped')),
  received_transaction_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (recurring_income_id, month),
  unique (id, user_id),
  check (to_char(expected_on, 'YYYY-MM') = month),
  foreign key (recurring_income_id, user_id)
    references public.recurring_incomes (id, user_id) on delete cascade
);
create index income_occurrences_user_month_idx on public.income_occurrences (user_id, month);

-- transactions -------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense', 'transfer')),
  amount_cents public.money_cents not null,
  description text not null check (char_length(btrim(description)) between 1 and 120),
  category public.category not null,
  occurred_on date not null, -- data local, sem hora
  account_id uuid,
  card_id uuid,
  transfer_account_id uuid,
  invoice_month public.month_key, -- fatura do cartão (por competência)
  bill_occurrence_id uuid,
  income_occurrence_id uuid,
  payment_method text
    check (payment_method in ('pix', 'dinheiro', 'debito', 'credito', 'boleto', 'transferencia')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),

  -- Gasto e entrada: exatamente um entre conta e cartão (entrada no cartão = estorno).
  constraint transactions_source_check check (
    type = 'transfer' or ((account_id is null) <> (card_id is null))
  ),
  -- Transferência: sai de uma conta e vai para outra conta OU para um cartão (pagar fatura).
  constraint transactions_transfer_check check (
    type <> 'transfer' or (
      account_id is not null
      and ((transfer_account_id is null) <> (card_id is null))
      and transfer_account_id is distinct from account_id
    )
  ),
  constraint transactions_transfer_target_check check (
    type = 'transfer' or transfer_account_id is null
  ),
  -- Tudo que envolve cartão pertence a uma fatura.
  constraint transactions_invoice_check check ((card_id is null) = (invoice_month is null)),
  constraint transactions_bill_link_check check (bill_occurrence_id is null or type = 'expense'),
  constraint transactions_income_link_check check (income_occurrence_id is null or type = 'income'),

  foreign key (account_id, user_id) references public.accounts (id, user_id),
  foreign key (transfer_account_id, user_id) references public.accounts (id, user_id),
  foreign key (card_id, user_id) references public.credit_cards (id, user_id),
  foreign key (bill_occurrence_id, user_id)
    references public.bill_occurrences (id, user_id) on delete set null (bill_occurrence_id),
  foreign key (income_occurrence_id, user_id)
    references public.income_occurrences (id, user_id) on delete set null (income_occurrence_id)
);
create index transactions_user_date_idx on public.transactions (user_id, occurred_on desc, created_at desc);
create index transactions_account_idx on public.transactions (account_id, occurred_on) where account_id is not null;
create index transactions_transfer_account_idx on public.transactions (transfer_account_id) where transfer_account_id is not null;
create index transactions_card_invoice_idx on public.transactions (card_id, invoice_month) where card_id is not null;
create unique index transactions_bill_occurrence_uidx on public.transactions (bill_occurrence_id) where bill_occurrence_id is not null;
create unique index transactions_income_occurrence_uidx on public.transactions (income_occurrence_id) where income_occurrence_id is not null;

alter table public.bill_occurrences
  add foreign key (paid_transaction_id, user_id)
    references public.transactions (id, user_id) on delete set null (paid_transaction_id);
alter table public.income_occurrences
  add foreign key (received_transaction_id, user_id)
    references public.transactions (id, user_id) on delete set null (received_transaction_id);
create index bill_occurrences_paid_tx_idx on public.bill_occurrences (paid_transaction_id);
create index income_occurrences_received_tx_idx on public.income_occurrences (received_transaction_id);

-- ai_usage (limite de mensagens do FinBot; guarda só o horário, nunca o conteúdo) --
create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index ai_usage_user_time_idx on public.ai_usage (user_id, created_at desc);

-- updated_at automático ----------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'accounts', 'credit_cards', 'recurring_bills', 'recurring_incomes',
    'bill_occurrences', 'income_occurrences', 'transactions'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;
