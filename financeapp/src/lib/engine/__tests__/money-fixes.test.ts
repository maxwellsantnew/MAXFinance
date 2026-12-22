import { describe, expect, it } from 'vitest'
import { AppError } from '@/lib/errors'
import { isPaidOff } from '@/lib/invoice'
import * as L from '../ledger'
import * as P from '../planning'
import { emptyData, type VaultData } from '../schema'
import { monthInsights } from '../summary'

const TODAY = '2026-12-21'

function base(balance = 50_000) {
  const d = emptyData()
  const bank = L.createAccount(d, { name: 'Banco', type: 'corrente', opening_balance_cents: balance, opening_date: '2026-10-01' })
  const card = L.createCard(d, { name: 'Roxo', limit_cents: 500_000, closing_day: 28, due_day: 5, payment_account_id: bank.id })
  return { d, bank, card }
}
const buy = (d: VaultData, card_id: string, amount_cents: number, occurred_on = TODAY) =>
  L.createTransaction(d, { type: 'expense', amount_cents, description: 'Compra', category: 'outros', occurred_on, card_id })
const problem = (run: () => unknown) => {
  try {
    run()
    return null
  } catch (e) {
    return e as AppError
  }
}

describe('Posso comprar? olha dia a dia', () => {
  /** Conta 500, salário 3.000 no dia 28, aluguel 2.500 no dia 5. */
  function life(balance = 50_000) {
    const all = base(balance)
    L.createIncome(all.d, { name: 'Salário', amount_cents: 300_000, day: 28, account_id: all.bank.id, start_month: '2026-12' })
    L.createBill(all.d, { name: 'Aluguel', amount_cents: 250_000, due_day: 5, category: 'moradia', start_month: '2027-01' })
    return all
  }

  it('não cabe quando o dinheiro acaba antes do salário, mesmo que o mês feche bem', () => {
    const { d, card } = life()
    const r = P.canBuy(d, { total_cents: 150_000, installments: 1, card_id: card.id }, TODAY)
    expect(r).toMatchObject({ verdict: 'nao_cabe', tightest_on: '2027-01-05', tightest_balance_cents: -50_000, short_by_cents: 50_000, already_short_month: null })
    // O fim do mês parecia bom: era daqui que saía o "cabe".
    expect(r.months[1]).toMatchObject({ month: '2027-01', after_cents: 250_000, lowest_cents: 100_000, lowest_after_cents: -50_000 })
  })

  it('no mesmo dia, o que vence sai antes de o salário entrar', () => {
    const { d, bank } = base(100_000)
    L.createIncome(d, { name: 'Salário', amount_cents: 300_000, day: 5, account_id: bank.id, start_month: '2027-01' })
    L.createBill(d, { name: 'Aluguel', amount_cents: 120_000, due_day: 5, category: 'moradia', start_month: '2027-01', end_month: '2027-01' })
    expect(P.canBuy(d, { total_cents: 1_000, installments: 1, card_id: null }, TODAY))
      .toMatchObject({ verdict: 'nao_cabe', tightest_on: '2027-01-05', tightest_balance_cents: -21_000, already_short_month: '2027-01' })
  })

  it('nunca diz que cabe quando já falta dinheiro antes do primeiro pagamento', () => {
    const { d, card } = life()
    L.createBill(d, { name: 'Escola', amount_cents: 60_000, due_day: 23, category: 'educação', start_month: '2026-12', end_month: '2026-12' })
    const r = P.canBuy(d, { total_cents: 5_000, installments: 1, card_id: card.id }, TODAY)
    expect(r).toMatchObject({ verdict: 'nao_cabe', already_short_month: '2026-12', tightest_on: '2026-12-23', tightest_balance_cents: -10_000 })
  })

  it('à vista na conta, a resposta combina com o "Livre até o salário"', () => {
    const { d } = life()
    L.createBill(d, { name: 'Luz', amount_cents: 15_000, due_day: 23, category: 'moradia', start_month: '2026-12' })
    const free = P.freeUntilPayday(d, TODAY)
    expect(free.max_cents).toBe(35_000)
    const at = (total_cents: number) => P.canBuy(d, { total_cents, installments: 1, card_id: null }, TODAY)
    expect(at(35_000)).toMatchObject({ verdict: 'apertado', tightest_on: '2026-12-23', tightest_balance_cents: 0 })
    expect(at(35_100).verdict).toBe('nao_cabe')
  })

  it('salário atrasado e não marcado não ajuda antes do próximo, como no "Livre"', () => {
    const { d, bank } = base(20_000)
    L.createIncome(d, { name: 'Salário', amount_cents: 300_000, day: 15, account_id: bank.id, start_month: '2026-12' })
    L.createBill(d, { name: 'Aluguel', amount_cents: 100_000, due_day: 5, category: 'moradia', start_month: '2027-01' })
    expect(P.canBuy(d, { total_cents: 1_000, installments: 1, card_id: null }, TODAY)).toMatchObject({ verdict: 'nao_cabe', tightest_on: '2027-01-05' })
    L.ensureMonth(d, '2026-12')
    L.incomeAction(d, d.income_occurrences[0].id, 'receive', { received_on: '2026-12-15', account_id: bank.id })
    expect(P.canBuy(d, { total_cents: 1_000, installments: 1, card_id: null }, TODAY).verdict).toBe('cabe')
  })

  it('os gastos do dia a dia saem aos poucos e somam o mês inteiro', () => {
    const { d, bank } = life()
    L.createTransaction(d, { type: 'expense', amount_cents: 100_001, description: 'Mercado', category: 'alimentação', occurred_on: '2026-11-10', account_id: bank.id })
    const months = P.projectMonths(d, 3, TODAY)
    expect(months.map((m) => m.variable_cents)).toEqual([100_001, 100_001, 100_001])
    expect(months[0].balance_cents).toBe(50_000 - 100_001 + 300_000 - 100_001)
  })

  it('responde na hora mesmo com muita coisa cadastrada', () => {
    const { d, bank, card } = life(5_000_000)
    for (let i = 0; i < 40; i++) L.createBill(d, { name: `Conta ${i}`, amount_cents: 5_000, due_day: (i % 28) + 1, category: 'outros', start_month: '2025-01' })
    L.createTransaction(d, { type: 'expense', amount_cents: 100_000, description: 'x', category: 'outros', occurred_on: '2026-11-10', account_id: bank.id })
    const start = performance.now()
    P.canBuy(d, { total_cents: 100_000_000, installments: 2, card_id: card.id }, TODAY)
    expect(performance.now() - start).toBeLessThan(1_500)
  })
})

describe('meses em que o app não foi aberto', () => {
  function rent() {
    const all = base()
    const bill = L.createBill(all.d, { name: 'Aluguel', amount_cents: 100_000, due_day: 5, category: 'moradia', start_month: '2026-06' })
    const income = L.createIncome(all.d, { name: 'Salário', amount_cents: 300_000, day: 28, start_month: '2026-11' })
    const months = (id: string) => [...all.d.bill_occurrences.filter((o) => o.recurring_bill_id === id), ...all.d.income_occurrences.filter((o) => o.recurring_income_id === id)].map((o) => o.month)
    return { ...all, bill, income, months }
  }

  it('gera do último mês que existe até o atual, sem repetir', () => {
    const { d, bill, income, months } = rent()
    L.ensureMonth(d, '2026-08')
    expect(L.ensureUntil(d, '2026-12')).toBe(true)
    expect(months(bill.id)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
    expect(months(income.id)).toEqual(['2026-11', '2026-12'])
    expect(L.ensureUntil(d, '2026-12')).toBe(false)
    expect(L.missingUntil(d, '2026-12')).toEqual({ bills: [], incomes: [] })
  })

  it('sem nenhum mês gerado, vem do começo da conta', () => {
    const { d, bill, months } = rent()
    L.ensureUntil(d, '2026-08')
    expect(months(bill.id)).toEqual(['2026-06', '2026-07', '2026-08'])
  })

  it('um mês futuro que a pessoa só olhou não esconde os que faltam', () => {
    const { d, bill, months } = rent()
    L.ensureUntil(d, '2026-06')
    L.ensureMonth(d, '2026-12')
    L.ensureUntil(d, '2026-09')
    expect(months(bill.id).sort()).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-12'])
  })

  it('tem limite e respeita o fim da conta', () => {
    const { d, bill, months } = rent()
    L.ensureUntil(d, '2036-01')
    expect(months(bill.id)).toHaveLength(L.CATCH_UP_MONTHS)
    const other = rent()
    L.endRecurring(other.d, other.bill.id, '2026-08')
    L.ensureUntil(other.d, '2026-12')
    expect(other.months(other.bill.id)).toEqual(['2026-06', '2026-07'])
  })
})

describe('primeiro mês de uma conta ou renda nova', () => {
  it('se o dia já passou e o deste mês já está resolvido, começa no próximo', () => {
    expect(L.firstMonthOf('2026-12', 5, true, TODAY)).toBe('2027-01')
    expect(L.firstMonthOf('2026-12', 5, false, TODAY)).toBe('2026-12')
    expect(L.firstMonthOf('2026-12', 28, true, TODAY)).toBe('2026-12')
  })

  it('olhando outro mês: o passado começa agora e o futuro começa nele', () => {
    expect(L.firstMonthOf('2026-09', 28, false, TODAY)).toBe('2026-12')
    expect(L.firstMonthOf('2026-09', 5, true, TODAY)).toBe('2027-01')
    expect(L.firstMonthOf('2027-03', 5, true, TODAY)).toBe('2027-03')
  })

  it('dia 31 chega no último dia de um mês curto', () => {
    expect(L.dayHasCome(31, '2026-11-30')).toBe(true)
    expect(L.dayHasCome(31, '2026-12-30')).toBe(false)
    expect(L.dayHasCome(Number.NaN, TODAY)).toBe(false)
  })

  it('salário que já está no saldo não conta outra vez', () => {
    const { d, bank } = base(300_000)
    L.createIncome(d, { name: 'Salário', amount_cents: 300_000, day: 5, account_id: bank.id, start_month: L.firstMonthOf('2026-12', 5, true, TODAY) })
    L.ensureUntil(d, '2026-12')
    expect(d.income_occurrences).toHaveLength(0)
    expect(P.freeUntilPayday(d, TODAY)).toMatchObject({ payday: '2027-01-05', unconfirmed_incomes: [], spendable_cents: 300_000 })
  })
})

describe('desfazer um pagamento', () => {
  it('volta para o valor do cadastro, pelo botão ou apagando o gasto', () => {
    const { d, bank } = base()
    L.createBill(d, { name: 'Luz', amount_cents: 10_000, due_day: 10, category: 'moradia', start_month: '2026-12' })
    L.createIncome(d, { name: 'Salário', amount_cents: 300_000, day: 5, start_month: '2026-12' })
    L.ensureMonth(d, '2026-12')
    const [bill] = d.bill_occurrences
    const [income] = d.income_occurrences
    L.billAction(d, bill.id, 'pay', { paid_on: TODAY, account_id: bank.id, amount_cents: 13_700 })
    L.billAction(d, bill.id, 'unpay')
    expect(bill).toMatchObject({ status: 'pending', amount_cents: 10_000, paid_transaction_id: null })
    L.billAction(d, bill.id, 'pay', { paid_on: TODAY, account_id: bank.id, amount_cents: 13_700 })
    L.deleteTransaction(d, bill.paid_transaction_id as string)
    expect(bill).toMatchObject({ status: 'pending', amount_cents: 10_000 })
    L.incomeAction(d, income.id, 'receive', { received_on: TODAY, account_id: bank.id, amount_cents: 250_000 })
    L.incomeAction(d, income.id, 'unreceive')
    expect(income).toMatchObject({ status: 'pending', amount_cents: 300_000, received_transaction_id: null })
    expect(d.transactions).toHaveLength(0)
  })
})

describe('pagamento de fatura', () => {
  it('recusa mais do que falta, com o motivo', () => {
    const { d, bank, card } = base()
    buy(d, card.id, 50_000)
    const pay = (amount_cents: number) => L.payInvoice(d, card.id, { invoice_month: '2027-01', account_id: bank.id, amount_cents, paid_on: TODAY })
    pay(20_000)
    expect(problem(() => pay(30_001))).toMatchObject({ code: 'validation', fields: { amount_cents: 'Maior do que falta pagar nesta fatura' } })
    pay(30_000)
    expect(problem(() => pay(1))?.message).toBe('Esta fatura já está paga.')
    expect(problem(() => L.payInvoice(d, card.id, { invoice_month: '2027-06', account_id: bank.id, amount_cents: 1, paid_on: TODAY }))?.message).toBe('Esta fatura não tem nada para pagar.')
    expect(d.transactions.filter((t) => t.type === 'transfer')).toHaveLength(2)
  })

  it('vale também para a transferência lançada à mão e para a edição', () => {
    const { d, bank, card } = base()
    buy(d, card.id, 50_000)
    const input = (amount_cents: number) => ({ type: 'transfer', amount_cents, occurred_on: TODAY, account_id: bank.id, card_id: card.id, invoice_month: '2027-01' })
    expect(problem(() => L.createTransaction(d, input(50_001)))?.code).toBe('validation')
    const tx = L.createTransaction(d, input(40_000))
    // O próprio pagamento não conta contra ele mesmo.
    L.updateTransaction(d, tx.id, input(50_000))
    expect(problem(() => L.updateTransaction(d, tx.id, input(50_001)))?.code).toBe('validation')
    expect(tx.amount_cents).toBe(50_000)
  })

  it('fatura aberta e toda paga é reconhecida como paga', () => {
    const { d, bank, card } = base()
    const open = () => L.listCards(d, TODAY)[0].open_invoice!
    expect(isPaidOff(open())).toBe(false)
    buy(d, card.id, 50_000)
    expect(isPaidOff(open())).toBe(false)
    L.payInvoice(d, card.id, { invoice_month: '2027-01', account_id: bank.id, amount_cents: 50_000, paid_on: TODAY })
    expect(open()).toMatchObject({ status: 'aberta', total_cents: 50_000, remaining_cents: 0 })
    expect(isPaidOff(open())).toBe(true)
    buy(d, card.id, 1_000)
    expect(isPaidOff(open())).toBe(false)
  })
})

describe('encerrar uma conta fixa', () => {
  function bill(start_month: string) {
    const all = base()
    const row = L.createBill(all.d, { name: 'Curso', amount_cents: 10_000, due_day: 10, category: 'educação', start_month })
    L.ensureUntil(all.d, '2026-12')
    return { ...all, row }
  }

  it('no primeiro mês, some já neste mês', () => {
    const { d, row } = bill('2026-12')
    expect(L.endsFrom(d, row.id, '2026-12')).toBe('2026-12')
    expect(L.endRecurring(d, row.id, '2026-12')).toBe('2026-12')
    expect(d.bill_occurrences).toHaveLength(0)
    // Sem nenhum mês, não fica um cadastro escondido.
    expect(d.recurring_bills).toHaveLength(0)
  })

  it('se a deste mês já foi paga, ela fica e o fim é no próximo', () => {
    const { d, bank, row } = bill('2026-12')
    L.billAction(d, d.bill_occurrences[0].id, 'pay', { paid_on: TODAY, account_id: bank.id })
    L.ensureMonth(d, '2027-01')
    expect(L.endsFrom(d, row.id, '2026-12')).toBe('2027-01')
    expect(L.endRecurring(d, row.id, '2026-12')).toBe('2027-01')
    expect(d.bill_occurrences.map((o) => [o.month, o.status])).toEqual([['2026-12', 'paid']])
    expect(d.recurring_bills[0].end_month).toBe('2026-12')
  })

  it('mantém os meses anteriores e serve para renda', () => {
    const { d, row } = bill('2026-10')
    L.endRecurring(d, row.id, '2026-12')
    expect(d.bill_occurrences.map((o) => o.month)).toEqual(['2026-10', '2026-11'])
    const income = L.createIncome(d, { name: 'Bolsa', amount_cents: 70_000, day: 28, start_month: '2026-11' })
    L.ensureUntil(d, '2026-12')
    expect(L.endRecurring(d, income.id, '2026-12')).toBe('2026-12')
    expect(d.income_occurrences.map((o) => o.month)).toEqual(['2026-11'])
  })
})

describe('atrasados', () => {
  it('conta fixa, fatura e dívida entram no sino e nos recados', () => {
    const { d, card } = base()
    buy(d, card.id, 7_000, '2026-11-10')
    expect(P.overdueDues(d, TODAY).map((o) => [o.kind, o.due_on])).toEqual([['invoice', '2026-12-05']])
    expect(monthInsights(d, '2026-12', TODAY)[0].text).toBe('A fatura Roxo está atrasada (R$ 70,00).')
    P.createDebt(d, { name: 'Moto', kind: 'financiamento', balance_cents: 50_000, monthly_rate_bp: 0, payment_cents: 10_000, due_day: 12, start_month: '2026-12' })
    L.createBill(d, { name: 'Luz', amount_cents: 5_000, due_day: 20, category: 'moradia', start_month: '2026-12' })
    L.createBill(d, { name: 'Vence hoje', amount_cents: 5_000, due_day: 21, category: 'moradia', start_month: '2026-12' })
    L.ensureMonth(d, '2026-12')
    expect(P.overdueDues(d, TODAY).map((o) => o.kind)).toEqual(['invoice', 'debt', 'bill'])
    expect(monthInsights(d, '2026-12', TODAY)[0].text).toBe('Há 3 contas atrasadas, somando R$ 220,00.')
  })
})

describe('lançamento que parece conta fixa', () => {
  it('acha pelo mesmo valor em até 5 dias, só se ainda estiver em aberto', () => {
    const { d, bank } = base()
    L.createBill(d, { name: 'Internet', amount_cents: 9_990, due_day: 24, category: 'moradia', start_month: '2026-12' })
    L.createIncome(d, { name: 'Salário', amount_cents: 300_000, day: 2, start_month: '2027-01' })
    L.ensureMonth(d, '2026-12')
    const match = (type: 'expense' | 'income', amount_cents: number, occurred_on: string) => P.pendingMatch(d, { type, amount_cents, occurred_on })
    expect(match('expense', 9_990, TODAY)).toEqual({ kind: 'bill', label: 'Internet' })
    expect(match('expense', 9_991, TODAY)).toBeNull()
    expect(match('expense', 9_990, '2026-12-18')).toBeNull()
    expect(match('income', 9_990, TODAY)).toBeNull()
    // Perto da virada, olha também o mês que ainda não foi gerado.
    expect(match('income', 300_000, '2026-12-30')).toEqual({ kind: 'income', label: 'Salário' })
    L.billAction(d, d.bill_occurrences[0].id, 'pay', { paid_on: TODAY, account_id: bank.id })
    expect(match('expense', 9_990, TODAY)).toBeNull()
  })
})

describe('recado da média mensal', () => {
  it('não compara com um mês que só tem parcela', () => {
    const { d, bank, card } = base()
    L.createInstallments(d, { card_id: card.id, description: 'TV', category: 'lazer', total_cents: 30_000, installments: 3, occurred_on: '2026-11-10' })
    L.createTransaction(d, { type: 'expense', amount_cents: 80_000, description: 'Mercado', category: 'alimentação', occurred_on: '2026-12-10', account_id: bank.id })
    const texts = () => monthInsights(d, '2026-12', TODAY).map((i) => i.text).join(' ')
    expect(texts()).not.toContain('média')
    L.createTransaction(d, { type: 'expense', amount_cents: 20_000, description: 'Mercado', category: 'alimentação', occurred_on: '2026-11-12', account_id: bank.id })
    expect(texts()).toContain('Os gastos já passaram da sua média mensal (R$ 300,00)')
  })
})
