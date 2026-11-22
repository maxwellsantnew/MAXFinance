/**
 * Confirma no banco de verdade (Supabase local) que o RLS isola os usuários:
 * B não lê, não altera, não exclui e não referencia dados de A.
 * Rode com: npx supabase start && npm run test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const configured = Boolean(url && anonKey && serviceKey)

const PASSWORD = 'senhaDeTeste123'
const stamp = Date.now()

async function signedInClient(email: string): Promise<SupabaseClient> {
  const client = createClient(url!, anonKey!, { auth: { persistSession: false } })
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (error) throw error
  return client
}

describe.skipIf(!configured)('RLS: isolamento entre usuários', () => {
  let admin: SupabaseClient
  let alice: SupabaseClient
  let bob: SupabaseClient
  const userIds: string[] = []
  let aliceAccount: string
  let aliceTx: string
  let aliceBill: string

  beforeAll(async () => {
    admin = createClient(url!, serviceKey!, { auth: { persistSession: false } })
    for (const name of ['alice', 'bob']) {
      const { data, error } = await admin.auth.admin.createUser({
        email: `${name}-${stamp}@rls.test`, password: PASSWORD, email_confirm: true,
      })
      if (error) throw error
      userIds.push(data.user.id)
    }
    alice = await signedInClient(`alice-${stamp}@rls.test`)
    bob = await signedInClient(`bob-${stamp}@rls.test`)

    const acc = await alice.from('accounts').insert({
      name: 'Conta da Alice', type: 'corrente', opening_balance_cents: 123456, opening_date: '2026-10-01',
    }).select('id').single()
    if (acc.error) throw acc.error
    aliceAccount = acc.data.id

    const tx = await alice.from('transactions').insert({
      type: 'expense', amount_cents: 999, description: 'Segredo da Alice', category: 'lazer',
      occurred_on: '2026-10-31', account_id: aliceAccount,
    }).select('id').single()
    if (tx.error) throw tx.error
    aliceTx = tx.data.id

    const bill = await alice.from('recurring_bills').insert({
      name: 'Aluguel da Alice', amount_cents: 150000, due_day: 10, category: 'moradia', start_month: '2026-10',
    }).select('id').single()
    if (bill.error) throw bill.error
    aliceBill = bill.data.id
  })

  afterAll(async () => {
    for (const id of userIds) await admin?.auth.admin.deleteUser(id)
  })

  it('a dona enxerga os próprios dados', async () => {
    const { data } = await alice.from('transactions').select('id, description')
    expect(data).toEqual([{ id: aliceTx, description: 'Segredo da Alice' }])
  })

  it.each(['profiles', 'accounts', 'transactions', 'recurring_bills', 'credit_cards', 'bill_occurrences'])(
    'B não lê nenhuma linha de A em %s',
    async (table) => {
      const { data, error } = await bob.from(table).select('*')
      expect(error).toBeNull()
      expect((data ?? []).filter((r: { user_id?: string }) => r.user_id === userIds[0])).toEqual([])
    },
  )

  it('B não lê A nem filtrando pelo id', async () => {
    const { data } = await bob.from('transactions').select('*').eq('id', aliceTx)
    expect(data).toEqual([])
  })

  it('B não vê o saldo de A pelas funções', async () => {
    const { data } = await bob.rpc('account_balances', { p_as_of: '2030-01-01' })
    expect(data).toEqual([])
    const { data: cashflow } = await bob.rpc('cashflow_totals', { p_from: '2026-01-01', p_to: '2026-12-31' }).single()
    expect(cashflow).toMatchObject({ expense_cents: 0 })
  })

  it('B não altera nem exclui dados de A', async () => {
    const upd = await bob.from('accounts').update({ name: 'invadida' }).eq('id', aliceAccount).select()
    expect(upd.data).toEqual([])
    const del = await bob.from('transactions').delete().eq('id', aliceTx).select()
    expect(del.data).toEqual([])
    const { data } = await alice.from('accounts').select('name').eq('id', aliceAccount).single()
    expect(data?.name).toBe('Conta da Alice')
  })

  it('B não consegue lançar na conta de A (FK composta)', async () => {
    const { error } = await bob.from('transactions').insert({
      type: 'expense', amount_cents: 1, description: 'x', category: 'outros', occurred_on: '2026-10-31', account_id: aliceAccount,
    })
    expect(error?.code).toBe('23503')
  })

  it('B não consegue criar linha em nome de A', async () => {
    const { error } = await bob.from('accounts').insert({
      user_id: userIds[0], name: 'falsa', type: 'corrente', opening_balance_cents: 0, opening_date: '2026-10-01',
    })
    expect(error?.code).toBe('42501')
  })

  it('B não paga a conta fixa de A', async () => {
    const occ = await alice.from('bill_occurrences').insert({
      recurring_bill_id: aliceBill, month: '2026-10', due_on: '2026-10-10', amount_cents: 150000,
    }).select('id').single()
    const { error } = await bob.rpc('pay_bill_occurrence', { p_occurrence_id: occ.data!.id, p_paid_on: '2026-10-10' })
    expect(error?.message).toContain('occurrence_not_found')
  })

  it('visitante sem login não acessa nada', async () => {
    const anon = createClient(url!, anonKey!, { auth: { persistSession: false } })
    const { data, error } = await anon.from('transactions').select('*')
    expect(data ?? []).toEqual([])
    expect(error?.code).toBe('42501')
  })

  it('ninguém lê a tabela de uso da IA diretamente', async () => {
    const { error } = await bob.from('ai_usage').select('*')
    expect(error?.code).toBe('42501')
  })
})
