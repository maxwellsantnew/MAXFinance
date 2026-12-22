import { describe, expect, it } from 'vitest'
import { buildReview, guessTarget, runImport, shouldInvert, undoImport } from '@/components/import/review'
import { indexHistory, suggest } from '@/components/transactions/suggest'
import { balancesAsOf, createAccount, createCard, createInstallments, createTransaction } from '../engine/ledger'
import { parseStatement } from '../engine/importers'
import { emptyData } from '../engine/schema'

function base() {
  const d = emptyData()
  const bank = createAccount(d, { name: 'Banco', institution: 'nubank', type: 'corrente', opening_balance_cents: 100_000, opening_date: '2026-11-01' })
  const card = createCard(d, { name: 'Cartão', limit_cents: 500_000, closing_day: 25, due_day: 5 })
  return { d, bank, card, account: { kind: 'account' as const, id: bank.id }, onCard: { kind: 'card' as const, id: card.id } }
}
const csv = (...lines: string[]) => parseStatement(['Data;Descrição;Valor', ...lines].join('\n'))

describe('conferência do extrato', () => {
  it('separa novo, já importado, parecido e pagamento de fatura', () => {
    const { d, bank, account } = base()
    const rows = csv('05/12/2026;PADARIA SOL;-12,00', '06/12/2026;ALUGUEL DEZ;-1.300,00', '07/12/2026;PAGAMENTO FATURA CARTAO;-450,00', '08/12/2026;PIX ANA;80,00')
    runImport(d, { rows: [{ ...rows[0], category: 'alimentação' }], target: account, invert: false })
    createTransaction(d, { type: 'expense', amount_cents: 130_000, description: 'Aluguel', category: 'moradia', occurred_on: '2026-12-05', account_id: bank.id })
    expect(buildReview(d, rows, account, false).map((r) => r.status)).toEqual(['duplicate', 'similar', 'invoice', 'new'])
  })

  it('um lançamento feito à mão só explica uma linha do extrato', () => {
    const { d, bank, account } = base()
    createTransaction(d, { type: 'expense', amount_cents: 500, description: 'Café', category: 'alimentação', occurred_on: '2026-12-05', account_id: bank.id })
    const rows = csv('05/12/2026;CAFE;-5,00', '06/12/2026;CAFE;-5,00', '20/12/2026;CAFE;-5,00')
    expect(buildReview(d, rows, account, false).map((r) => r.status)).toEqual(['similar', 'new', 'new'])
  })

  it('reconhece a parcela já lançada pela fatura, mesmo com a data da compra', () => {
    const { d, card, onCard } = base()
    createInstallments(d, { card_id: card.id, description: 'Notebook', category: 'educação', total_cents: 100_000, installments: 10, occurred_on: '2026-11-27' })
    const [row] = buildReview(d, csv('10/12/2026;LOJA 1/10;100,00'), onCard, true)
    expect(row).toMatchObject({ status: 'installment', signed_cents: -10_000 })
  })

  it('sugere trocar o sinal só em fatura com quase tudo positivo', () => {
    const { account, onCard } = base()
    const invoice = csv('05/12/2026;A;10,00', '05/12/2026;B;20,00', '05/12/2026;C;30,00', '05/12/2026;D;30,00', '05/12/2026;E;30,00', '05/12/2026;PAGAMENTO RECEBIDO;-300,00')
    expect(shouldInvert(invoice, onCard)).toBe(true)
    expect(shouldInvert(invoice, account)).toBe(false)
    expect(shouldInvert(csv('05/12/2026;A;-10,00', '06/12/2026;B;-1,00'), onCard)).toBe(false)
  })

  it('acha a conta pelo número do banco e o cartão pelo tipo do arquivo', () => {
    const { d, account, onCard } = base()
    expect(guessTarget(d, '<OFX><BANKID>0260<ACCTID>1')).toEqual(account)
    expect(guessTarget(d, '<OFX><BANKID>341<ACCTID>1')).toBeNull()
    expect(guessTarget(d, '<OFX><CREDITCARDMSGSRSV1>')).toEqual(onCard)
  })

  it('usa a categoria que a pessoa já deu e desfaz a importação inteira', () => {
    const { d, bank, account } = base()
    createTransaction(d, { type: 'expense', amount_cents: 999, description: 'Mercado Livre', category: 'vestuário', occurred_on: '2026-11-05', account_id: bank.id })
    const review = buildReview(d, csv('05/12/2026;MERCADO LIVRE SP;-40,00', '06/12/2026;MERCADO BOM;-50,00'), account, false)
    expect(review.map((r) => r.category)).toEqual(['vestuário', 'alimentação'])
    const before = balancesAsOf(d, '2026-12-31').get(bank.id)
    const result = runImport(d, { rows: review, target: account, invert: false })
    expect(result.ids).toHaveLength(2)
    expect(balancesAsOf(d, '2026-12-31').get(bank.id)).toBe((before ?? 0) - 9_000)
    undoImport(d, result)
    expect(balancesAsOf(d, '2026-12-31').get(bank.id)).toBe(before)
  })
})

describe('sugestão ao lançar', () => {
  it('usa o último lançamento parecido, sem ligar para acento nem número', () => {
    const { d, bank, card } = base()
    const add = (description: string, category: string, occurred_on: string, source: object) => createTransaction(d, { type: 'expense', amount_cents: 100, description, category, occurred_on, ...source })
    add('Farmácia', 'saúde', '2026-12-01', { account_id: bank.id })
    add('Farmácia São João', 'outros', '2026-12-05', { card_id: card.id })
    const history = indexHistory(d.transactions)
    expect(suggest(history, 'farmacia', 'expense')).toMatchObject({ category: 'saúde', source: { kind: 'account', id: bank.id } })
    expect(suggest(history, 'FARMACIA SAO JOAO 123', 'expense')).toMatchObject({ category: 'outros', source: { kind: 'card' } })
    expect(suggest(history, 'farmacia nova', 'expense')).toMatchObject({ category: 'saúde', from: 'historico' })
    expect(suggest(history, 'Pix enviado', 'expense')).toBeNull()
    expect(suggest(history, 'Uber', 'expense')).toMatchObject({ category: 'transporte', from: 'palavra', source: null })
    expect(suggest(history, 'farmacia', 'income')).toBeNull()
    expect(suggest(history, '   ', 'expense')).toBeNull()
  })
})
