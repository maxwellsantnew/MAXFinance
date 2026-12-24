import { describe, expect, it } from 'vitest'
import * as L from '@/lib/engine/ledger'
import * as P from '@/lib/engine/planning'
import { emptyData } from '@/lib/engine/schema'
import { monthInsights } from '@/lib/engine/summary'

describe('recados do mês', () => {
  it('não mostram números quando os valores estão escondidos', () => {
    const d = emptyData()
    const bank = L.createAccount(d, { name: 'Banco', type: 'corrente', opening_balance_cents: 100_000, opening_date: '2026-10-01' })
    const spend = (amount_cents: number, occurred_on: string) =>
      L.createTransaction(d, { type: 'expense', amount_cents, description: 'x', category: 'lazer', occurred_on, account_id: bank.id })
    spend(1_000, '2026-11-10')
    spend(12_345, '2026-12-10')
    P.setLimit(d, { category: 'lazer', amount_cents: 10_000 })
    L.createBill(d, { name: 'Curso', amount_cents: 8_000, due_day: 1, category: 'educação', start_month: '2026-12', end_month: '2026-12' })
    L.ensureMonth(d, '2026-12')
    const texts = () => monthInsights(d, '2026-12', '2026-12-30').map((i) => i.text)
    expect(texts().join(' ')).toContain('R$ 123,45')
    expect(texts().join(' ')).toContain('falta 1 dia para o mês acabar')
    d.settings.hide_values = true
    expect(texts()).toHaveLength(5)
    expect(texts().join(' ')).not.toMatch(/R\$ \d/)
  })
})
