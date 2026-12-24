import { describe, expect, it } from 'vitest'
import { buildReview, runImport, undoImport, type ImportRequest, type ReviewRow } from '@/components/import/review'
import { importStatement, placeOnCard, readStatement } from '../engine/importers'
import {
  billAction, createAccount, createBill, createCard, createIncome, createInstallments, createTransaction, ensureMonth, monthOverview, pushTransaction,
} from '../engine/ledger'
import { emptyData, validateImported, type VaultData } from '../engine/schema'

function base() {
  const d = emptyData()
  const bank = createAccount(d, { name: 'Banco', type: 'corrente', opening_balance_cents: 100_000, opening_date: '2026-11-01' })
  // Fecha dia 25 e vence dia 5: compra de 5 de outubro entra na fatura de novembro.
  const card = createCard(d, { name: 'Cartão', limit_cents: 500_000, closing_day: 25, due_day: 5 })
  return { d, bank, card, account: { kind: 'account' as const, id: bank.id }, onCard: { kind: 'card' as const, id: card.id } }
}
const csv = (...lines: string[]) => readStatement(['Data;Descrição;Valor', ...lines].join('\n')).rows
const invoice = (...lines: string[]) => readStatement(['Data de compra;Descrição;Parcela;Valor (em US$);Valor (em R$)', ...lines].join('\n')).rows
/** O que a tela faz ao confirmar: importa o que está marcado. */
const confirm = (d: VaultData, rows: ReviewRow[], target: ImportRequest['target'], invert = false) =>
  runImport(d, { rows: rows.map((r) => ({ ...r, again: r.status === 'duplicate' })), target, invert })
const statuses = (rows: ReviewRow[]) => rows.map((r) => r.status)

const OCTOBER = ['05/10/2026;LOJA;1/3;0;55,00', '10/10/2026;MERCADO;Única;0;80,00']
const NOVEMBER = ['05/10/2026;LOJA;2/3;0;55,00', '12/11/2026;PADARIA;-;0;9,00']

describe('parcelas do cartão', () => {
  it('cada parcela entra uma vez, na fatura dela, mesmo com a data da compra repetida', () => {
    const { d, onCard } = base()
    confirm(d, buildReview(d, invoice(...OCTOBER), onCard, true), onCard, true)
    const november = buildReview(d, invoice(...NOVEMBER), onCard, true)
    expect(statuses(november)).toEqual(['new', 'new'])
    confirm(d, november, onCard, true)
    expect(d.transactions.map((t) => [t.description, t.occurred_on, t.invoice_month])).toEqual([
      ['LOJA 1/3', '2026-10-05', '2026-11'], ['MERCADO', '2026-10-10', '2026-11'], ['LOJA 2/3', '2026-11-05', '2026-12'], ['PADARIA', '2026-11-12', '2026-12'],
    ])
    expect(statuses(buildReview(d, invoice(...OCTOBER, ...NOVEMBER), onCard, true))).toEqual(Array(4).fill('duplicate'))
  })

  it('não empurra a parcela que já vem com a data do mês cobrado', () => {
    const { card } = base()
    const place = (...lines: string[]) => placeOnCard(invoice(...lines), card, '2026-12-22').map((r) => [r.occurred_on, r.invoice_month])
    expect(place('05/11/2026;LOJA;2 de 3;0;55,00', '12/11/2026;PADARIA;;0;9,00')).toEqual([['2026-11-05', '2026-12'], ['2026-11-12', '2026-12']])
    // Vários meses no mesmo arquivo: a série mostra como o banco escreve a data.
    expect(place('05/10/2026;LOJA;1/3;0;55,00', '05/11/2026;LOJA;2/3;0;55,00', '05/12/2026;LOJA;3/3;0;55,00').map(([, m]) => m)).toEqual(['2026-11', '2026-12', '2027-01'])
    expect(place('05/10/2026;LOJA;1/3;0;55,00', '05/10/2026;LOJA;2/3;0;55,00', '05/10/2026;LOJA;3/3;0;55,00').map(([, m]) => m)).toEqual(['2026-11', '2026-12', '2027-01'])
    // Só parcelas no arquivo: vale a fatura aberta hoje.
    expect(place('05/10/2026;LOJA;02/03;0;55,00')).toEqual([['2026-11-05', '2026-12']])
    expect(place('10/12/2026;LOJA;02/03;0;55,00')).toEqual([['2026-12-10', '2027-01']])
  })

  it('lê a parcela escrita na descrição e não repete o número', () => {
    const rows = csv('05/11/2026;Loja - Parcela 2/10;55,00', '05/11/2026;COMPRA 02/10;55,00')
    expect(rows.map((r) => [r.description, r.installment])).toEqual([['Loja - Parcela 2/10', { number: 2, total: 10 }], ['COMPRA 02/10', null]])
    expect(invoice('05/11/2026;LOJA 02/10;2/10;0;55,00')[0].description).toBe('LOJA 02/10')
    expect(invoice('05/11/2026;LOJA;Única;0;55,00', '05/11/2026;LOJA;1/1;0;55,00').map((r) => r.description)).toEqual(['LOJA', 'LOJA'])
  })

  it('reconhece o que uma versão antiga importou, sem travar as parcelas seguintes', () => {
    const { d, card, onCard } = base()
    const old = (day: string, name: string, cents: number, created_at = '2026-10-28T12:00:00.000Z') => pushTransaction(d, {
      type: 'expense', amount_cents: cents, description: name, category: 'outros', occurred_on: day, card_id: card.id, invoice_month: '2026-11',
      import_key: `|${day}|${cents}|${name.toLowerCase()}`, created_at,
    })
    old('2026-10-05', 'LOJA', 5_500)
    old('2026-10-10', 'MERCADO', 8_000)
    expect(statuses(buildReview(d, invoice(...OCTOBER), onCard, true))).toEqual(['duplicate', 'duplicate'])
    expect(statuses(buildReview(d, invoice(...NOVEMBER), onCard, true))).toEqual(['new', 'new'])
    // Importada quando a 2ª parcela já tinha sido cobrada: o mesmo arquivo não entra de novo.
    old('2026-10-07', 'SAPATO', 7_000, '2026-11-20T12:00:00.000Z')
    old('2026-11-12', 'PADARIA', 900, '2026-11-20T12:00:01.000Z').invoice_month = '2026-12'
    expect(statuses(buildReview(d, invoice('07/10/2026;SAPATO;2/4;0;70,00', '12/11/2026;PADARIA;;0;9,00'), onCard, true))).toEqual(['duplicate', 'duplicate'])
    expect(statuses(buildReview(d, invoice('07/10/2026;SAPATO;3/4;0;70,00', '12/12/2026;FEIRA;;0;9,00'), onCard, true))).toEqual(['new', 'new'])
  })

  it('a pessoa pode importar uma linha igual, e a próxima leitura conta as duas', () => {
    const { d, bank, account } = base()
    const rows = csv('05/12/2026;CAFE;-5,00')
    confirm(d, buildReview(d, rows, account, false), account)
    expect(importStatement(d, rows, { account_id: bank.id })).toBe(0)
    const again = buildReview(d, rows, account, false)
    expect(statuses(again)).toEqual(['duplicate'])
    confirm(d, again, account)
    expect(d.transactions).toHaveLength(2)
    expect(statuses(buildReview(d, csv('05/12/2026;CAFE;-5,00', '05/12/2026;CAFE;-5,00', '05/12/2026;CAFE;-5,00'), account, false))).toEqual(['duplicate', 'duplicate', 'new'])
  })

  it('a compra parcelada feita no app avisa e não repete', () => {
    const { d, card, onCard } = base()
    createInstallments(d, { card_id: card.id, description: 'Notebook', category: 'educação', total_cents: 100_001, installments: 3, occurred_on: '2026-10-05' })
    // O banco soma os centavos que sobram só na primeira parcela.
    const rows = buildReview(d, invoice('05/10/2026;LOJA INFO;2/3;0;333,33', '12/11/2026;PADARIA;;0;9,00', '13/11/2026;OUTRA;;0;333,33'), onCard, true)
    expect(statuses(rows)).toEqual(['installment', 'new', 'new'])
    expect(rows[0].match).toMatchObject({ description: 'Notebook', installment_number: 2 })
    // Mesmo valor em outra fatura não é a parcela.
    expect(statuses(buildReview(d, csv('20/09/2026;LOJA;333,34'), onCard, true))).toEqual(['new'])
  })
})

describe('contas e rendas fixas', () => {
  function fixed() {
    const b = base()
    createBill(b.d, { name: 'Aluguel', amount_cents: 130_000, due_day: 10, category: 'moradia', account_id: b.bank.id, start_month: '2026-11' })
    createBill(b.d, { name: 'Luz', amount_cents: 15_000, due_day: 12, category: 'moradia', start_month: '2026-11' })
    createIncome(b.d, { name: 'Salário', amount_cents: 420_000, day: 1, account_id: b.bank.id, start_month: '2026-11' })
    return b
  }
  const ROWS = ['30/11/2026;PIX RECEBIDO EMPRESA;4.200,00', '09/12/2026;PIX IMOBILIARIA;-1.300,00', '14/12/2026;ENEL LUZ;-158,20', '15/12/2026;MERCADO;-150,00']

  it('dá baixa em vez de contar duas vezes, mesmo sem o mês ter sido aberto', () => {
    const { d, bank, account } = fixed()
    const review = buildReview(d, csv(...ROWS), account, false)
    expect(review.map((r) => [r.status, r.settle?.name])).toEqual([['settle', 'Salário'], ['settle', 'Aluguel'], ['settle', 'Luz'], ['new', undefined]])
    expect(d.bill_occurrences).toEqual([])
    const result = confirm(d, review, account)
    expect(result.ids).toHaveLength(4)
    expect(d.transactions).toHaveLength(4)
    expect(d.bill_occurrences).toMatchObject([
      { month: '2026-12', status: 'paid', amount_cents: 130_000, paid_transaction_id: result.ids[1] }, { month: '2026-12', status: 'paid', amount_cents: 15_820 },
    ])
    expect(d.income_occurrences).toMatchObject([{ month: '2026-12', status: 'received', received_transaction_id: result.ids[0] }])
    expect(d.transactions[1]).toMatchObject({ description: 'Aluguel', category: 'moradia', occurred_on: '2026-12-09', account_id: bank.id, amount_cents: 130_000 })
    ensureMonth(d, '2026-12')
    expect(monthOverview(d, '2026-12', '2026-12-22').summary).toMatchObject({ bills_pending_cents: 0, incomes_pending_cents: 0, expense_cents: 130_000 + 15_820 + 15_000 })
    expect(() => validateImported(JSON.parse(JSON.stringify(d)))).not.toThrow()
    expect(statuses(buildReview(d, csv(...ROWS), account, false))).toEqual(Array(4).fill('duplicate'))
  })

  it('desfazer devolve tudo como estava', () => {
    const { d, account } = fixed()
    ensureMonth(d, '2026-12')
    // Valor só deste mês, diferente do cadastro.
    d.bill_occurrences[1].amount_cents = 16_000
    const before = structuredClone(d)
    undoImport(d, confirm(d, buildReview(d, csv(...ROWS), account, false), account))
    expect(d).toEqual(before)

    const fresh = fixed()
    const empty = structuredClone(fresh.d)
    undoImport(fresh.d, confirm(fresh.d, buildReview(fresh.d, csv(...ROWS), fresh.account, false), fresh.account))
    expect(fresh.d).toEqual(empty)
  })

  it('valor diferente só combina com o nome da conta, e data longe não combina', () => {
    const { d, account } = fixed()
    const rows = csv('12/12/2026;POSTO;-158,20', '12/12/2026;ENEL LUZ;-190,00', '16/12/2026;PIX IMOBILIARIA;-1.300,00', '01/12/2026;SALARIO;3.000,00')
    expect(statuses(buildReview(d, rows, account, false))).toEqual(Array(4).fill('new'))
  })

  it('cada conta casa com uma linha só, e o nome vale mais que o valor', () => {
    const { d, account } = fixed()
    const rows = csv('12/12/2026;MERCADO;-150,00', '13/12/2026;CONTA DE LUZ;-151,00', '13/12/2026;FEIRA;-150,00')
    expect(statuses(buildReview(d, rows, account, false))).toEqual(['new', 'settle', 'new'])
    // "Não é": a linha entra comum, e a conta fica livre para a outra.
    const refused = buildReview(d, rows, account, false, new Set([rows[1].key]))
    expect(statuses(refused)).toEqual(['settle', 'new', 'new'])
    confirm(d, buildReview(d, rows, account, false, new Set(rows.map((r) => r.key))), account)
    expect(d.bill_occurrences).toEqual([])
    expect(d.transactions.map((t) => t.description)).toEqual(['MERCADO', 'CONTA DE LUZ', 'FEIRA'])
  })

  it('o que já foi lançado ou pago à mão não entra de novo', () => {
    const { d, bank, account } = fixed()
    ensureMonth(d, '2026-12')
    billAction(d, d.bill_occurrences[0].id, 'pay', { paid_on: '2026-12-10', account_id: bank.id })
    createTransaction(d, { type: 'expense', amount_cents: 15_000, description: 'Conta de luz', category: 'moradia', occurred_on: '2026-12-12', account_id: bank.id })
    expect(statuses(buildReview(d, csv('14/12/2026;PIX IMOBILIARIA;-1.300,00', '12/12/2026;ENEL LUZ;-150,00'), account, false))).toEqual(['similar', 'similar'])
  })

  it('conta fixa paga no cartão dá baixa na fatura certa; renda nunca cai no cartão', () => {
    const { d, card, onCard } = fixed()
    const review = buildReview(d, csv('12/12/2026;ENEL LUZ;150,00', '01/12/2026;ESTORNO;-4.200,00'), onCard, true)
    expect(statuses(review)).toEqual(['settle', 'new'])
    confirm(d, review, onCard, true)
    expect(d.transactions[0]).toMatchObject({ card_id: card.id, account_id: null, invoice_month: '2027-01', description: 'Luz', bill_occurrence_id: d.bill_occurrences[0].id })
  })

  it('pagamento de fatura com o mesmo valor de uma conta continua desmarcado', () => {
    const { d, account } = fixed()
    expect(statuses(buildReview(d, csv('12/12/2026;PAGAMENTO FATURA CARTAO;-150,00'), account, false))).toEqual(['invoice'])
  })

  it('se a conta mudou depois da conferência, nada é importado pela metade', () => {
    const { d, bank, account } = fixed()
    ensureMonth(d, '2026-12')
    const review = buildReview(d, csv(...ROWS), account, false)
    billAction(d, d.bill_occurrences[0].id, 'pay', { paid_on: '2026-12-10', account_id: bank.id })
    expect(() => confirm(d, review, account)).toThrow('Nada foi importado')
  })
})
