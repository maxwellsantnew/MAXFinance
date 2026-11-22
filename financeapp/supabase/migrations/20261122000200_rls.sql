-- =============================================================================
-- Row Level Security: cada usuário só enxerga e altera as próprias linhas.
-- =============================================================================

-- Schema não exposto pela API (o PostgREST só publica `public`).
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- 2FA: se o usuário tem um fator TOTP verificado, a sessão precisa estar em AAL2.
-- SECURITY DEFINER porque o papel `authenticated` não lê auth.mfa_factors.
create or replace function private.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
         where f.user_id = auth.uid() and f.status = 'verified'
      );
$$;
revoke all on function private.mfa_satisfied() from public, anon;
grant execute on function private.mfa_satisfied() to authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'accounts', 'credit_cards', 'recurring_bills', 'recurring_incomes',
    'bill_occurrences', 'income_occurrences', 'transactions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    -- Visitante sem login (anon) não tem acesso nenhum.
    execute format('revoke all on public.%I from anon', t);

    execute format(
      'create policy "%1$s: select own" on public.%1$I for select to authenticated
         using ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "%1$s: insert own" on public.%1$I for insert to authenticated
         with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "%1$s: update own" on public.%1$I for update to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "%1$s: delete own" on public.%1$I for delete to authenticated
         using ((select auth.uid()) = user_id)', t);

    -- Política restritiva: soma-se às de cima com AND.
    execute format(
      'create policy "%1$s: require mfa when enrolled" on public.%1$I as restrictive
         to authenticated using ((select private.mfa_satisfied()))', t);
  end loop;
end;
$$;

-- O perfil é criado pelo gatilho de cadastro; o usuário não insere nem apaga o
-- próprio perfil diretamente (a exclusão acontece em cascata com a conta).
drop policy "profiles: insert own" on public.profiles;
drop policy "profiles: delete own" on public.profiles;

-- ai_usage: sem políticas => nenhum acesso direto. Só a função consume_ai_quota
-- (security definer) lê e grava.
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
