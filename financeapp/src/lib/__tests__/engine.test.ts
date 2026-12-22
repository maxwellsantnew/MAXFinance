import { describe, expect, it } from 'vitest'
import { AppError } from '../errors'
import * as L from '../engine/ledger'
import * as P from '../engine/planning'
import { convertOnlineExport, decodeStatement, duplicateKeys, importStatement, parseStatement, transactionsToCsv } from '../engine/importers'
import { emptyData, upgradeData, validateImported, type VaultData } from '../engine/schema'
import { monthInsights } from '../engine/summary'

const TODAY = '2026-12-10'

function base() {
  const d = emptyData()
  const bank = L.createAccount(d, { name: 'Banco', type: 'corrente', opening_balance_cents: 100_000, opening_date: '2026-12-01' })
  const savings = L.createAccount(d, { name: 'Poupança', type: 'poupanca', opening_balance_cents: 500_000, opening_date: '2026-12-01' })
  const card = L.createCard(d, { name: 'Roxo', limit_cents: 300_000, closing_day: 25, due_day: 5, payment_account_id: bank.id })
  return { d, bank, savings, card }
}
const spend = (d: VaultData, account_id: string, amount_cents: number, occurred_on: string, extra = {}) =>
  L.createTransaction(d, { type: 'expense', amount_cents, description: 'Gasto', category: 'outros', occurred_on, account_id, ...extra })
const balance = (d: VaultData, id: string, on = TODAY) => L.balancesAsOf(d, on).get(id)
const errorCode = (run: () => unknown) => { try { run(); return 'ok' } catch (e) { return e instanceof AppError ? e.code : String(e) } }

describe('saldos e lançamentos', () => {
  it('soma entradas, saídas e transferências até a data', () => {
    const { d, bank, savings } = base()
    spend(d, bank.id, 10_000, '2026-12-05')
    spend(d, bank.id, 7_000, '2026-12-20')
    L.createTransaction(d, { type: 'transfer', amount_cents: 20_000, occurred_on: '2026-12-06', account_id: bank.id, transfer_account_id: savings.id })
    expect(balance(d, bank.id)).toBe(70_000)
    expect(balance(d, savings.id)).toBe(520_000)
    expect(balance(d, bank.id, '2026-12-31')).toBe(63_000)
  })

  it('lançamento anterior à abertura não muda o saldo de hoje', () => {
    const { d, bank } = base()
    spend(d, bank.id, 10_000, '2026-11-20')
    expect(balance(d, bank.id)).toBe(100_000)
    expect(balance(d, bank.id, '2026-11-10')).toBe(110_000)
  })

  it('ajusta o saldo com um lançamento de ajuste', () => {
    const { d, bank } = base()
    expect(L.adjustBalance(d, bank.id, { target_balance_cents: 88_000, occurred_on: TODAY })).toEqual({ adjusted: true, diff_cents: -12_000 })
    expect(balance(d, bank.id)).toBe(88_000)
    expect(L.monthOverview(d, '2026-12', TODAY).summary).toMatchObject({ expense_cents: 0, adjustments_cents: -12_000 })
  })

  it('não apaga conta nem cartão em uso', () => {
    const { d, bank, savings, card } = base()
    spend(d, bank.id, 100, TODAY)
    L.createTransaction(d, { type: 'expense', amount_cents: 100, description: 'x', category: 'outros', occurred_on: TODAY, card_id: card.id })
    expect(errorCode(() => L.deleteAccount(d, bank.id))).toBe('in_use')
    expect(errorCode(() => L.deleteCard(d, card.id))).toBe('in_use')
    L.deleteAccount(d, savings.id)
    expect(d.accounts).toHaveLength(1)
  })

  it('recusa entrada inválida com mensagem por campo', () => {
    const { d, bank } = base()
    try {
      spend(d, bank.id, 0, TODAY)
      expect.unreachable()
    } catch (e) {
      expect((e as AppError).fields).toHaveProperty('amount_cents')
    }
    expect(d.transactions).toHaveLength(0)
  })

  it('busca sem ligar para acento e pagina de 30 em 30', () => {
    const { d, bank } = base()
    for (let i = 0; i < 35; i++) spend(d, bank.id, 100 + i, TODAY, { description: i === 3 ? 'Pão de açúcar' : 'Outro' })
    expect(L.listTransactions(d, { mes: '2026-12', page: 2 })).toMatchObject({ total: 35, pageSize: 30 })
    expect(L.listTransactions(d, { mes: '2026-12', page: 2 }).items).toHaveLength(5)
    expect(L.listTransactions(d, { mes: '2026-12', page: 1, q: 'acucar' }).total).toBe(1)
  })
})

describe('cartão e parcelas', () => {
  it('compra parcelada cai em faturas seguidas e soma o total certo', () => {
    const { d, card } = base()
    const rows = L.createInstallments(d, { card_id: card.id, description: 'TV', category: 'lazer', total_cents: 100_001, installments: 3, occurred_on: '2026-12-10' })
    expect(rows.map((r) => r.invoice_month)).toEqual(['2027-01', '2027-02', '2027-03'])
    expect(rows.map((r) => r.occurred_on)).toEqual(['2026-12-10', '2027-01-10', '2027-02-10'])
    expect(rows.map((r) => r.amount_cents)).toEqual([33_334, 33_334, 33_333])
    expect(L.listCards(d, TODAY)[0].available_cents).toBe(300_000 - 100_001)
  })

  it('cadastra compra em andamento a partir da parcela atual', () => {
    const { d, card } = base()
    const rows = L.createInstallments(d, { card_id: card.id, description: 'Sofá', category: 'moradia', total_cents: 100_000, installments: 10, first_number: 8, occurred_on: TODAY })
    expect(rows.map((r) => r.installment_number)).toEqual([8, 9, 10])
  })

  it('apaga todas ou só as futuras, e edita todas de uma vez', () => {
    const { d, card } = base()
    const make = () => L.createInstallments(d, { card_id: card.id, description: 'TV', category: 'lazer', total_cents: 90_000, installments: 3, occurred_on: TODAY })[0].installment_group as string
    const a = make()
    L.updateInstallments(d, a, { category: 'moradia' })
    expect(d.transactions.every((t) => t.category === 'moradia')).toBe(true)
    expect(L.deleteInstallments(d, a, 'future', TODAY)).toBe(2)
    expect(d.transactions).toHaveLength(1)
    L.deleteInstallments(d, a, 'all', TODAY)
    expect(d.transactions).toHaveLength(0)
  })

  it('pagar a fatura libera o limite', () => {
    const { d, bank, card } = base()
    L.createTransaction(d, { type: 'expense', amount_cents: 50_000, description: 'x', category: 'outros', occurred_on: TODAY, card_id: card.id })
    L.payInvoice(d, card.id, { invoice_month: '2027-01', account_id: bank.id, amount_cents: 50_000, paid_on: TODAY })
    expect(L.listCards(d, TODAY)[0].available_cents).toBe(300_000)
    expect(balance(d, bank.id)).toBe(50_000)
  })
})

describe('contas e rendas fixas', () => {
  function withBill() {
    const all = base()
    const bill = L.createBill(all.d, { name: 'Aluguel', amount_cents: 40_000, due_day: 31, category: 'moradia', start_month: '2026-11' })
    L.ensureMonth(all.d, '2026-11')
    L.ensureMonth(all.d, '2026-12')
    return { ...all, bill }
  }

  it('gera uma vez por mês, com dia 31 ajustado', () => {
    const { d } = withBill()
    expect(L.ensureMonth(d, '2026-12')).toBe(false)
    expect(d.bill_occurrences.map((o) => o.due_on)).toEqual(['2026-11-30', '2026-12-31'])
    expect(L.monthOverview(d, '2026-12', TODAY).overdue).toHaveLength(1)
  })

  it('pagar cria o gasto; apagar o gasto reabre a conta', () => {
    const { d, bank } = withBill()
    const occ = d.bill_occurrences[1]
    L.billAction(d, occ.id, 'pay', { paid_on: TODAY, account_id: bank.id, amount_cents: 41_000 })
    expect(occ).toMatchObject({ status: 'paid', amount_cents: 41_000 })
    expect(balance(d, bank.id)).toBe(59_000)
    expect(errorCode(() => L.billAction(d, occ.id, 'pay', { paid_on: TODAY, account_id: bank.id }))).toBe('conflict')
    L.deleteTransaction(d, occ.paid_transaction_id as string)
    expect(occ).toMatchObject({ status: 'pending', paid_transaction_id: null })
    L.billAction(d, occ.id, 'pay', { paid_on: TODAY, account_id: bank.id })
    L.billAction(d, occ.id, 'unpay')
    expect(d.transactions).toHaveLength(0)
    expect(occ.status).toBe('pending')
  })

  it('editar muda só o que está pendente, a partir do mês', () => {
    const { d, bank, bill } = withBill()
    L.billAction(d, d.bill_occurrences[0].id, 'pay', { paid_on: TODAY, account_id: bank.id })
    L.updateBill(d, bill.id, { amount_cents: 50_000, due_day: 15 }, '2026-11')
    expect(d.bill_occurrences[0]).toMatchObject({ amount_cents: 40_000, due_on: '2026-11-30' })
    expect(d.bill_occurrences[1]).toMatchObject({ amount_cents: 50_000, due_on: '2026-12-15' })
  })

  it('apagar mantém o gasto no histórico', () => {
    const { d, bank, bill } = withBill()
    L.billAction(d, d.bill_occurrences[0].id, 'pay', { paid_on: TODAY, account_id: bank.id })
    L.deleteBill(d, bill.id)
    expect(d.bill_occurrences).toHaveLength(0)
    expect(d.transactions).toHaveLength(1)
    expect(d.transactions[0].bill_occurrence_id).toBeNull()
  })
})

describe('dívidas', () => {
  const debt = (d: VaultData, extra = {}) =>
    P.createDebt(d, { name: 'Empréstimo', kind: 'emprestimo', balance_cents: 100_000, monthly_rate_bp: 200, payment_cents: 30_000, due_day: 20, start_month: '2026-12', ...extra })

  it('calcula parcelas, juros e fim', () => {
    const { d } = base()
    const s = P.debtSchedule(debt(d))
    expect(s.installments.map((i) => i.amount_cents)).toEqual([30_000, 30_000, 30_000, 14_595])
    expect(s).toMatchObject({ never_ends: false, ends_on: '2027-03', total_interest_cents: 4_595 })
  })

  it('avisa quando a parcela não cobre os juros', () => {
    const { d } = base()
    expect(P.debtSchedule(debt(d, { monthly_rate_bp: 3000 }))).toMatchObject({ never_ends: true, ends_on: null })
  })

  it('pagar e desfazer volta exatamente ao saldo anterior', () => {
    const { d, bank } = base()
    const row = debt(d)
    const tx = P.payDebt(d, row.id, { month: '2026-12', paid_on: TODAY, account_id: bank.id })
    expect(d.debts[0].balance_cents).toBe(72_000)
    expect(errorCode(() => P.payDebt(d, row.id, { month: '2026-12', paid_on: TODAY, account_id: bank.id }))).toBe('conflict')
    P.payDebt(d, row.id, { month: '2026-12', paid_on: TODAY, account_id: bank.id, amount_cents: 2_000, extra: true })
    expect(d.debts[0].balance_cents).toBe(70_000)
    L.deleteTransaction(d, d.transactions[1].id)
    L.deleteTransaction(d, tx.id)
    expect(d.debts[0].balance_cents).toBe(100_000)
    expect(balance(d, bank.id)).toBe(100_000)
  })

  it('não aceita pagar mais do que falta', () => {
    const { d, bank } = base()
    const row = debt(d)
    expect(errorCode(() => P.payDebt(d, row.id, { month: '2026-12', paid_on: TODAY, account_id: bank.id, amount_cents: 200_000 }))).toBe('validation')
  })

  it('avalanche nunca paga mais juros que bola de neve', () => {
    const { d } = base()
    debt(d, { name: 'Cartão', balance_cents: 300_000, monthly_rate_bp: 1200, payment_cents: 50_000 })
    debt(d, { name: 'Pequena', balance_cents: 50_000, monthly_rate_bp: 100, payment_cents: 5_000 })
    const plans = P.payoffPlans(d, 20_000)
    expect(plans?.avalanche.finished).toBe(true)
    expect(plans!.avalanche.interest_cents).toBeLessThanOrEqual(plans!.snowball.interest_cents)
  })
})

describe('metas e limites', () => {
  it('guarda, retira e não deixa ficar negativo', () => {
    const { d } = base()
    const g = P.createGoal(d, { name: 'Viagem', target_cents: 100_000, monthly_cents: 20_000 })
    P.addGoalEntry(d, g.id, { amount_cents: 5_000, occurred_on: TODAY })
    expect(errorCode(() => P.addGoalEntry(d, g.id, { amount_cents: -6_000, occurred_on: TODAY }))).toBe('validation')
    expect(P.listGoals(d, TODAY)[0]).toMatchObject({ saved_cents: 5_000, pending_this_month_cents: 15_000, reserved_cents: 5_000, percent: 5 })
    P.updateGoal(d, g.id, { name: 'Viagem longa' })
    expect(d.goals[0]).toMatchObject({ icon: '🎯', monthly_cents: 20_000, name: 'Viagem longa' })
  })

  it('mede o limite por categoria', () => {
    const { d, bank } = base()
    P.setLimit(d, { category: 'outros', amount_cents: 10_000 })
    spend(d, bank.id, 8_500, TODAY)
    expect(P.limitUsage(d, '2026-12')[0]).toMatchObject({ percent: 85, status: 'near', left_cents: 1_500 })
    P.setLimit(d, { category: 'outros', amount_cents: null })
    expect(d.limits).toHaveLength(0)
  })
})

describe('Livre até o salário', () => {
  function month() {
    const all = base()
    L.createIncome(all.d, { name: 'Salário', amount_cents: 250_000, day: 20, account_id: all.bank.id, start_month: '2026-12' })
    L.createBill(all.d, { name: 'Luz', amount_cents: 15_000, due_day: 15, category: 'moradia', start_month: '2026-12' })
    L.createBill(all.d, { name: 'Aluguel', amount_cents: 80_000, due_day: 25, category: 'moradia', start_month: '2026-12' })
    return all
  }

  it('desconta só o que vence antes do salário', () => {
    const { d } = month()
    const f = P.freeUntilPayday(d, TODAY)
    expect(f).toMatchObject({ payday: '2026-12-20', days: 10, spendable_cents: 100_000, commitments_cents: 15_000, max_cents: 85_000, margin_cents: 2_000, min_cents: 83_000, status: 'ok' })
    expect(f.range).toEqual({ low: 83_000, high: 85_000 })
    expect(f.items.map((i) => i.label)).toEqual(['Luz'])
  })

  it('não conta a poupança e reserva o dinheiro das metas', () => {
    const { d } = month()
    const g = P.createGoal(d, { name: 'Viagem', target_cents: 100_000, monthly_cents: 10_000 })
    P.addGoalEntry(d, g.id, { amount_cents: 4_000, occurred_on: TODAY })
    expect(P.freeUntilPayday(d, TODAY).commitments_cents).toBe(15_000 + 6_000 + 4_000)
  })

  it('inclui conta atrasada, dívida, fatura e gasto já agendado', () => {
    const { d, bank, card } = month()
    L.createBill(d, { name: 'Água', amount_cents: 5_000, due_day: 5, category: 'moradia', start_month: '2026-12', end_month: '2026-12' })
    P.createDebt(d, { name: 'Moto', kind: 'financiamento', balance_cents: 50_000, monthly_rate_bp: 0, payment_cents: 10_000, due_day: 12, start_month: '2026-12' })
    L.createTransaction(d, { type: 'expense', amount_cents: 7_000, description: 'antiga', category: 'outros', occurred_on: '2026-11-20', card_id: card.id })
    spend(d, bank.id, 3_000, '2026-12-14', { description: 'Presente' })
    const f = P.freeUntilPayday(d, TODAY)
    expect(f.items.map((i) => [i.kind, i.amount_cents])).toEqual([['bill', 5_000], ['invoice', 7_000], ['debt', 10_000], ['scheduled', 3_000], ['bill', 15_000]])
  })

  it('diz quanto falta quando o dinheiro não cobre', () => {
    const { d, bank } = month()
    spend(d, bank.id, 95_000, TODAY)
    expect(P.freeUntilPayday(d, TODAY)).toMatchObject({ status: 'short', short_by_cents: 10_000, range: { low: 0, high: 0 }, per_day_cents: 0 })
  })

  it('sem renda cadastrada usa o fim do mês e avisa', () => {
    const { d } = base()
    expect(P.freeUntilPayday(d, TODAY)).toMatchObject({ payday: '2027-01-01', payday_assumed: true })
  })

  it('lembra de renda que já devia ter caído', () => {
    const { d, bank } = base()
    L.createIncome(d, { name: 'Vale', amount_cents: 10_000, day: 5, account_id: bank.id, start_month: '2026-12' })
    const f = P.freeUntilPayday(d, TODAY)
    expect(f.unconfirmed_incomes.map((i) => i.label)).toEqual(['Vale'])
    expect(f.payday).toBe('2027-01-05')
  })
})

describe('Posso comprar?', () => {
  function life() {
    const all = base()
    L.createIncome(all.d, { name: 'Salário', amount_cents: 200_000, day: 5, account_id: all.bank.id, start_month: '2027-01' })
    L.createBill(all.d, { name: 'Aluguel', amount_cents: 150_000, due_day: 10, category: 'moradia', start_month: '2027-01' })
    return all
  }

  it('cabe quando sobra em todos os meses', () => {
    const { d, card } = life()
    const r = P.canBuy(d, { total_cents: 60_000, installments: 3, card_id: card.id }, TODAY)
    expect(r).toMatchObject({ verdict: 'cabe', installment_cents: 20_000, first_month: '2027-01', last_month: '2027-03', short_by_cents: 0 })
    expect(r.months[1]).toMatchObject({ month: '2027-01', balance_cents: 150_000, after_cents: 130_000 })
  })

  it('não cabe à vista agora, mas diz a partir de quando cabe', () => {
    const { d } = life()
    const r = P.canBuy(d, { total_cents: 120_000, installments: 1, card_id: null }, TODAY)
    expect(r).toMatchObject({ verdict: 'nao_cabe', short_by_cents: 20_000, fits_from: '2027-01' })
  })

  it('sugere mais parcelas quando é isso que resolve', () => {
    const { d, card } = life()
    const r = P.canBuy(d, { total_cents: 290_000, installments: 1, card_id: card.id }, TODAY)
    expect(r.verdict).toBe('nao_cabe')
    expect(r.fits_with_installments).toBeGreaterThan(1)
    expect(P.canBuy(d, { total_cents: 290_000, installments: r.fits_with_installments as number, card_id: card.id }, TODAY).verdict).toBe('cabe')
  })

  it('avisa limite do cartão e aperto que já existia', () => {
    const { d, bank, card } = life()
    expect(P.canBuy(d, { total_cents: 400_000, installments: 10, card_id: card.id }, TODAY).over_card_limit).toBe(true)
    L.updateAccount(d, bank.id, { archived: true })
    L.createBill(d, { name: 'Escola', amount_cents: 90_000, due_day: 10, category: 'educação', start_month: '2027-01' })
    expect(P.canBuy(d, { total_cents: 10_000, installments: 1, card_id: card.id }, TODAY)).toMatchObject({ verdict: 'nao_cabe', already_short_month: '2027-01' })
  })

  it('considera o gasto variável de costume', () => {
    const { d, bank } = life()
    spend(d, bank.id, 30_000, '2026-11-10')
    spend(d, bank.id, 10_000, '2026-10-10')
    expect(P.typicalVariableSpending(d, '2026-12')).toBe(20_000)
    expect(P.projectMonths(d, 2, TODAY)[0].variable_cents).toBe(20_000)
  })
})

describe('Linha da liberdade', () => {
  it('ordena o que acaba e soma o dinheiro que volta', () => {
    const { d, bank, card } = base()
    L.createInstallments(d, { card_id: card.id, description: 'TV', category: 'lazer', total_cents: 30_000, installments: 3, occurred_on: TODAY })
    P.createDebt(d, { name: 'Moto', kind: 'financiamento', balance_cents: 50_000, monthly_rate_bp: 0, payment_cents: 10_000, due_day: 12, start_month: '2026-12' })
    L.createBill(d, { name: 'Curso', amount_cents: 8_000, due_day: 12, category: 'educação', start_month: '2026-12', end_month: '2027-01' })
    const line = P.freedomLine(d, TODAY)
    expect(line.events.map((e) => [e.label, e.free_from, e.freed_so_far_cents])).toEqual([['Curso', '2027-02', 8_000], ['TV', '2027-04', 18_000], ['Moto', '2027-05', 28_000]])
    expect(line).toMatchObject({ debt_free_from: '2027-05', monthly_freed_cents: 28_000, total_remaining_cents: 96_000 })
    expect(line.months.slice(0, 5).map((m) => m.committed_cents)).toEqual([18_000, 28_000, 20_000, 20_000, 10_000])
    // Pagar a fatura tira a parcela da linha.
    L.payInvoice(d, card.id, { invoice_month: '2027-01', account_id: bank.id, amount_cents: 10_000, paid_on: TODAY })
    expect(P.freedomLine(d, TODAY).events.find((e) => e.label === 'TV')?.remaining_count).toBe(2)
  })

  it('não promete data quando uma dívida não acaba', () => {
    const { d } = base()
    P.createDebt(d, { name: 'Rotativo', kind: 'cartao', balance_cents: 100_000, monthly_rate_bp: 1500, payment_cents: 10_000, due_day: 12, start_month: '2026-12' })
    expect(P.freedomLine(d, TODAY)).toMatchObject({ debt_free_from: null, has_commitments: true, endless: [{ label: 'Rotativo' }] })
  })
})

describe('importação', () => {
  const ofx = '<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261205120000[-3:BRT]<TRNAMT>-45.90<FITID>a1<MEMO>IFOOD *PIZZA</STMTTRN><STMTTRN><DTPOSTED>20261206<TRNAMT>1500.00<FITID>a2<MEMO>PIX RECEBIDO</STMTTRN></OFX>'

  it('lê OFX, adivinha a categoria e não importa duas vezes', () => {
    const { d, bank } = base()
    const rows = parseStatement(ofx)
    expect(rows.map((r) => [r.occurred_on, r.amount_cents])).toEqual([['2026-12-05', -4_590], ['2026-12-06', 150_000]])
    expect(importStatement(d, rows, { account_id: bank.id })).toBe(2)
    expect(d.transactions.map((t) => t.category)).toEqual(['alimentação', 'receita'])
    expect(duplicateKeys(d, { account_id: bank.id }).size).toBe(2)
    expect(importStatement(d, rows, { account_id: bank.id })).toBe(0)
  })

  it('lê CSV brasileiro, com ponto e vírgula e acentos do Windows', () => {
    const text = 'Extrato\nData;Histórico;Valor\n05/12/2026;Café;-1.234,56\n05/12/2026;Café;-1.234,56\n'
    const bytes = Uint8Array.from([...text].map((c) => c.charCodeAt(0)))
    const rows = parseStatement(decodeStatement(bytes))
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ description: 'Café', amount_cents: -123_456 })
    expect(rows[0].key).not.toBe(rows[1].key)
  })

  it('lê CSV de cartão com valor positivo e inverte', () => {
    const { d, card } = base()
    const rows = parseStatement('date,title,amount\n2026-12-05,"Loja, Centro",45.90\n')
    importStatement(d, rows, { card_id: card.id, invert: true })
    expect(d.transactions[0]).toMatchObject({ type: 'expense', amount_cents: 4_590, invoice_month: '2027-01', description: 'Loja, Centro' })
  })

  it('recusa arquivo sem as colunas', () => {
    expect(errorCode(() => parseStatement('oi\ntudo bem'))).toBe('validation')
  })

  it('converte os dados baixados da versão online', () => {
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
    const file = {
      exported_at: 'x', user: { email: 'nao-deve-entrar@x.y' },
      data: {
        profiles: [{ display_name: 'Ana', user_id: id(9) }],
        accounts: [{ id: id(1), user_id: id(9), name: 'Banco', institution: null, type: 'corrente', opening_balance_cents: '1000', opening_date: '2026-01-01', archived: false, created_at: '2026-01-01T00:00:00Z' }],
        credit_cards: [], recurring_bills: [], recurring_incomes: [], bill_occurrences: [], income_occurrences: [],
        transactions: [{ id: id(2), user_id: id(9), type: 'expense', amount_cents: 250, description: 'Pão', category: 'alimentação', occurred_on: '2026-01-02', account_id: id(1), card_id: null, transfer_account_id: null, invoice_month: null, bill_occurrence_id: null, income_occurrence_id: null, payment_method: 'pix', created_at: '2026-01-02T00:00:00Z' }],
      },
    }
    const d = convertOnlineExport(file)
    expect(d.display_name).toBe('Ana')
    expect(balance(d, id(1))).toBe(750)
    expect(JSON.stringify(d)).not.toContain('nao-deve-entrar')
    expect(errorCode(() => convertOnlineExport({ data: {} }))).toBe('validation')
  })

  it('planilha exportada não executa fórmula', () => {
    const { d, bank } = base()
    spend(d, bank.id, 1_050, TODAY, { description: '=HYPERLINK("x")' })
    expect(transactionsToCsv(d)).toContain(`"'=HYPERLINK(""x"")";outros;-10,50;"Banco"`)
  })
})

describe('formato dos dados', () => {
  it('completa o que falta e recusa ligação quebrada', () => {
    const { d, bank } = base()
    spend(d, bank.id, 100, TODAY)
    const copy = JSON.parse(JSON.stringify(d))
    expect(validateImported(copy)).toEqual(d)
    delete copy.settings
    delete copy.goals
    expect(upgradeData(copy).settings.theme).toBe('system')
    copy.transactions[0].account_id = 'nao-existe'
    expect(() => validateImported(copy)).toThrow('ligados a contas')
    expect(() => upgradeData({ ...copy, schema: 99 })).toThrow('versão mais nova')
  })

  it('gera avisos do mês', () => {
    const { d, bank } = base()
    P.setLimit(d, { category: 'outros', amount_cents: 10_000 })
    spend(d, bank.id, 12_000, TODAY)
    expect(monthInsights(d, '2026-12', TODAY).map((i) => i.text)).toContain('O limite de outros passou em R$ 20,00.')
  })
})
