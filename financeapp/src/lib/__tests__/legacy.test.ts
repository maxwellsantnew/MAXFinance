import { describe, expect, it } from 'vitest'
import { decryptLegacyPayload } from '@/lib/legacy-decrypt'
import { convertLegacyState, legacyStateSchema } from '@/lib/legacy'

// Gerado com crypto-js 4.2.0 e a chave fixa da versão antiga, no mesmo formato
// do store antigo (JSON serializado duas vezes).
const CRYPTOJS_VECTOR = 'U2FsdGVkX19sFiyYe4POzUaZztfN9Vffw62NL5QWIdWfrDU1SKUzchBxr0RIJtThgUmxJw03pEWCeS/IX3NtTiygvqOuy+zTpZ5dNjAOspN+G5hQcXzww8Qx6qAHKDxhixIyKDaYBxQym07B5j/bdM4fA8qh/rr+sNwhPdlqleO+HxQlv+EL50HQs8a8MmgLyoHs+9ELeIsPDgBO0Eo7N/eRRZ+bNZsenioWsfuFoOXEYE6o9OaGidvWIpqk+YLPjjm6SP8Wc489b7NNwafBdp50OAIzCXEEITLxzFSJ9/dZ26poc4Lj/FUZ0yyjO18Gp3f3f8yUCPGg8sGqk6IcASQH8x9lcxHv5Y9lQYehr3x/I2qn2Zp9WiTHlzPJe/bZsM5KIX2u5cHAfILM13meCmsFpwpCFjFDE1etI8DetwfsbI53LpyhDJTYY3afEZnsbOY3hXHvyv2f6ueTDjDmhLAik6emiV8MqQT02nVnxA94hTnXNSPW0LaFKtfV8V5TghMa6vgAYzBC8mLLoD/EzgCqfBQ2jB9pJa/RhHqVaB190l/KgFWx9Oe673UhAPcbbr4Nx9jE0OLkO8koJgQWGkMZWZrYZSygb2p0f7GbEg9ZIAnG+Mxp2HN5RZAx4jRjVpQBR75qrl6qYZdOWOr7fKGl4XLTXdRceY7sea9OI9nuGY2z/xRuvcSz6byGe0UCOAoJ87qB31baK5gmytzOUIf1nidt6+1WBPpgEvjqQKQxA8+57AQWyB4XDxLtqoLb1hDESTCTChHFTIbhn/mSHT/JRY3P4ij85TraaKT/Y+iOzuE6VyYkbNFs2CelljIE9GRWEuH7zdHh4lRx0YZTv16i7zGY/EET3txMc9Bzc5pz6cN88EmR4FLS/U0lZ6J6vkYhIA3y1I6es4CO135KgjK3L/T8rqQvzeuF9et1Unxd4smAvJ3sVzfgklHTCJv2vnx0Z+Rszi8VxmoRm8pSiYGPzA79Ma06iMlefcjzzH1kS9THc5tPecakYuxjejuDXvpKA6Omdz9SSj3WGR3FKKZRrFRZRKGNemMwEfF19nwmkToxaGnaDodJL0RlWcz8JIWWKb3FI6bvK1Yic7PlOA=='

describe('decryptLegacyPayload', () => {
  it('lê o formato do crypto-js sem depender da biblioteca', async () => {
    const state = (await decryptLegacyPayload(CRYPTOJS_VECTOR)) as Record<string, unknown>
    expect(state).not.toBeNull()
    expect(state.userName).toBe('Maria')
    expect(state.monthlyIncome).toBe(4000)
    expect((state.transactions as unknown[]).length).toBe(2)
  })

  it('devolve null para dados corrompidos', async () => {
    expect(await decryptLegacyPayload('não é base64')).toBeNull()
    expect(await decryptLegacyPayload(btoa('Salted__12345678' + 'x'.repeat(16)))).toBeNull()
  })
})

describe('convertLegacyState', () => {
  const now = new Date('2026-11-22T15:00:00Z')
  let n = 0
  const ids = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`

  it('converte bancos, cartões, contas do mês, renda e transações', async () => {
    const raw = await decryptLegacyPayload(CRYPTOJS_VECTOR)
    const rows = convertLegacyState(legacyStateSchema.parse(raw), now, ids)

    expect(rows.display_name).toBe('Maria')

    const itau = rows.accounts.find((a) => a.name === 'Itaú')!
    expect(itau).toMatchObject({ institution: 'itau', type: 'poupanca', opening_balance_cents: 250075, opening_date: '2026-11-22', archived: false })

    const history = rows.accounts.find((a) => a.archived)!
    expect(history).toMatchObject({ name: 'Histórico importado', opening_balance_cents: 0, opening_date: '2026-11-23' })

    // O gasto antigo de 01/11 01:30 UTC era 31/10 22:30 em São Paulo.
    const almoco = rows.transactions.find((t) => t.description === 'Almoço')!
    expect(almoco).toMatchObject({ amount_cents: 4590, occurred_on: '2026-10-31', account_id: history.id, payment_method: 'pix' })

    const freela = rows.transactions.find((t) => t.description === 'Freela')!
    expect(freela).toMatchObject({ type: 'income', amount_cents: 123456, category: 'receita' })

    const card = rows.credit_cards[0]
    expect(card).toMatchObject({ name: 'Nubank', limit_cents: 500000, closing_day: 3, due_day: 10, payment_account_id: itau.id })
    const used = rows.transactions.find((t) => t.card_id === card.id)!
    // Compra em 22/11 com fechamento dia 3 -> fatura de dezembro.
    expect(used).toMatchObject({ amount_cents: 32050, invoice_month: '2026-12', account_id: null })

    expect(rows.recurring_bills).toHaveLength(1)
    expect(rows.recurring_bills[0]).toMatchObject({ name: 'Aluguel', amount_cents: 150000, due_day: 10, start_month: '2026-10' })
    expect(rows.bill_occurrences).toEqual([
      expect.objectContaining({ month: '2026-10', due_on: '2026-10-10', status: 'paid', amount_cents: 150000 }),
    ])

    expect(rows.recurring_incomes[0]).toMatchObject({ amount_cents: 400000, start_month: '2026-11', account_id: itau.id })
  })

  it('agrupa a mesma conta fixa de vários meses e ignora lixo', () => {
    const state = legacyStateSchema.parse({
      transactions: [{ type: 'expense', amount: -5, description: 'x', category: 'x', date: 'x', paymentMethod: 'x' }],
      bills: [
        { name: 'Internet', amount: 99.9, dueDay: 31, category: 'moradia', paid: true, month: '2026-01' },
        { name: 'internet ', amount: 109.9, dueDay: 31, category: 'moradia', paid: false, month: '2026-02' },
        { name: 'Inválida', amount: 10, dueDay: 5, category: 'moradia', paid: false, month: '2026-13' },
      ],
      creditCards: [], banks: [], monthlyIncome: 0, userName: '',
    })
    const rows = convertLegacyState(state, now, ids)
    expect(rows.transactions).toHaveLength(0)
    expect(rows.accounts).toHaveLength(0)
    expect(rows.recurring_bills).toHaveLength(1)
    expect(rows.recurring_bills[0]).toMatchObject({ amount_cents: 10990, start_month: '2026-01' })
    expect(rows.bill_occurrences.map((o) => [o.month, o.due_on, o.status])).toEqual([
      ['2026-01', '2026-01-31', 'paid'],
      ['2026-02', '2026-02-28', 'pending'],
    ])
  })

  it('aceita dados parciais ou com tipos errados', () => {
    const state = legacyStateSchema.parse({ userName: 42, banks: 'x' })
    expect(convertLegacyState(state, now, ids).accounts).toEqual([])
  })
})
