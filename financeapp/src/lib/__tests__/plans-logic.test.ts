import { describe, expect, it } from 'vitest'
import { freeParts, freeText, homeBlocks, todayText, twoColumns } from '@/components/home/logic'
import {
  answerWithoutIncome, axisText, debtFromPurchase, durationText, freeMonth, friendlyDate, futureInstallments, goalPace, inMonth, limitStatus, milestones, parseRate, plural,
  purchaseAnswer, rateText, tabFromPath,
} from '@/components/plans/logic'
import * as L from '@/lib/engine/ledger'
import * as P from '@/lib/engine/planning'
import { emptyData } from '@/lib/engine/schema'
import { formatBRL } from '@/lib/money'
import { debtCreateSchema } from '@/lib/validation'

const TODAY = '2026-12-10'

function base() {
  const d = emptyData()
  const bank = L.createAccount(d, { name: 'Banco', type: 'corrente', opening_balance_cents: 100_000, opening_date: '2026-12-01' })
  const card = L.createCard(d, { name: 'Cartão', limit_cents: 300_000, closing_day: 25, due_day: 5 })
  return { d, bank, card }
}

describe('textos', () => {
  it('data só com a primeira letra maiúscula', () => {
    expect(todayText('2026-12-21')).toBe('Segunda-feira, 21 de dezembro')
    expect(friendlyDate('2027-01-05')).toBe('terça, 5\u00a0de\u00a0janeiro')
    expect(friendlyDate('2027-01-09')).toBe('sábado, 9\u00a0de\u00a0janeiro')
  })

  it('mês atual, plural e juros', () => {
    expect(inMonth('2026-12', '2026-12')).toBe('neste mês')
    expect(inMonth('2027-03', '2026-12')).toBe('em março de 2027')
    expect([plural(1, 'dia', 'dias'), plural(3, 'dia', 'dias')]).toEqual(['1 dia', '3 dias'])
    expect([parseRate('2,9'), parseRate('2,9%'), parseRate('12.5'), parseRate(''), parseRate('abc')]).toEqual([290, 290, 1250, 0, null])
    expect([rateText(290), rateText(300), rateText(1234), rateText(5)]).toEqual(['2,9', '3', '12,34', '0,05'])
  })

  it('duração e rótulo de eixo', () => {
    expect([durationText(1), durationText(8), durationText(24), durationText(31)]).toEqual(['1 mês', '8 meses', '2 anos', '2 anos e 7 meses'])
    expect(axisText(135_000)).toBe('1,35\u00a0mil')
    expect([axisText(0), axisText(45_000), axisText(150_000), axisText(-1_500_000), axisText(3_000_000), axisText(250_000_000)]).toEqual(['0', '450', '1,5\u00a0mil', '-15\u00a0mil', '30\u00a0mil', '2,5\u00a0mi'])
  })

  it('lê a aba do endereço', () => {
    expect(tabFromPath('/planos#dividas')).toBe('dividas')
    expect(tabFromPath('/planos?mes=2026-10#metas')).toBe('metas')
    expect(tabFromPath('/planos')).toBe('comprar')
    expect(tabFromPath('/planos#nada')).toBe('comprar')
  })
})

describe('Início', () => {
  it('respeita ordem, visibilidade, modo e mês', () => {
    const { settings } = emptyData()
    const home = [{ id: 'mensagem' as const, visible: true }, ...settings.home.filter((b) => b.id !== 'mensagem').map((b) => ({ ...b, visible: b.id !== 'saldos' }))]
    expect(homeBlocks({ mode: 'completo', home }, true)[0]).toBe('mensagem')
    expect(homeBlocks({ mode: 'completo', home }, true)).not.toContain('saldos')
    expect(homeBlocks({ mode: 'simples', home: settings.home }, true)).toEqual(['livre', 'saldos', 'pendentes', 'mensagem'])
    expect(homeBlocks({ mode: 'completo', home: settings.home }, false)).toEqual(['resumo', 'saldos', 'pendentes', 'limites', 'categorias', 'mensagem'])
    expect(twoColumns(['resumo', 'saldos', 'pendentes', 'cartoes', 'metas'])).toEqual([['resumo', 'cartoes', 'metas'], ['saldos', 'pendentes']])
  })

  it('escolhe o número e a frase do "Livre até o salário"', () => {
    const { d, bank } = base()
    expect(freeText(P.freeUntilPayday(d, TODAY))).toEqual({ title: 'Livre até o fim do mês', cents: 98_000, tone: 'ok', until: 'até o fim do mês' })
    L.createIncome(d, { name: 'Salário', amount_cents: 100_000, day: 5, start_month: '2027-01' })
    L.createBill(d, { name: 'Aluguel', amount_cents: 99_000, due_day: 20, category: 'moradia', start_month: '2026-12' })
    const tight = P.freeUntilPayday(d, TODAY)
    expect(freeText(tight)).toEqual({ title: 'Livre até o salário', cents: 1_000, tone: 'tight', until: 'até terça, 5\u00a0de\u00a0janeiro' })
    expect(freeParts(tight)).toEqual({ committed: 99, margin: 1, free: 0, missing: 0 })
    L.createTransaction(d, { type: 'expense', amount_cents: 50_000, description: 'x', category: 'outros', occurred_on: TODAY, account_id: bank.id })
    const short = P.freeUntilPayday(d, TODAY)
    expect(freeText(short)).toMatchObject({ title: 'Vai faltar até o salário', cents: 49_000, tone: 'short' })
    expect(freeParts(short).missing).toBeCloseTo(49.49, 1)
    expect(freeParts(short).committed).toBeCloseTo(50.51, 1)
  })

  it('a barra não mostra dinheiro livre quando a conta está negativa', () => {
    const { d, bank } = base()
    L.createTransaction(d, { type: 'expense', amount_cents: 130_000, description: 'x', category: 'outros', occurred_on: TODAY, account_id: bank.id })
    expect(freeParts(P.freeUntilPayday(d, TODAY))).toEqual({ committed: 0, margin: 0, free: 0, missing: 100 })
  })
})

describe('Posso comprar?', () => {
  it('responde em palavras, com o motivo em números', () => {
    const { d, bank, card } = base()
    L.createIncome(d, { name: 'Salário', amount_cents: 50_000, day: 5, start_month: '2027-01' })
    const answer = (total_cents: number, installments = 1, card_id: string | null = null) =>
      purchaseAnswer(P.canBuy(d, { total_cents, installments, card_id }, TODAY), 2_000, formatBRL, '2026-12')
    expect(answer(10_000)).toEqual({ title: 'Cabe', tone: 'positive', reason: 'No momento mais apertado, neste mês, ainda sobram R$ 900,00.' })
    expect(answer(99_000)).toMatchObject({ title: 'Cabe, mas fica apertado', reason: 'Neste mês sobram só R$ 10,00, menos que a folga de R$ 20,00 para imprevistos.' })
    expect(answer(160_000, 1, card.id)).toMatchObject({ title: 'Hoje não cabe', reason: 'Em janeiro de 2027 faltariam R$ 100,00 para fechar as contas.' })
    expect(bank.id).toBeTruthy()
  })

  it('sem renda, compara só com o que está livre hoje', () => {
    const { d } = base()
    const free = P.freeUntilPayday(d, TODAY)
    expect(answerWithoutIncome(50_000, free, formatBRL)).toMatchObject({ title: 'Cabe no que está livre hoje', tone: 'neutral' })
    expect(answerWithoutIncome(99_000, free, formatBRL).title).toBe('Passa do que está livre hoje')
  })

  it('parcela fora do cartão vira dívida com o mesmo número de parcelas', () => {
    const { d, bank } = base()
    const input = debtFromPurchase({ description: 'Sofá', total_cents: 100_000, installments: 3, account_id: bank.id, today: TODAY })
    expect(debtCreateSchema.safeParse(input).success).toBe(true)
    P.createDebt(d, input)
    const [debt] = P.listDebts(d, TODAY)
    expect(debt.schedule.installments.map((i) => [i.due_on, i.amount_cents])).toEqual([['2026-12-10', 33_334], ['2027-01-10', 33_334], ['2027-02-10', 33_332]])
    expect(debt.schedule.total_interest_cents).toBe(0)
  })
})

describe('Linha da liberdade', () => {
  it('junta o que acaba no mesmo mês e fecha o anel no fim', () => {
    const { d, card } = base()
    L.createInstallments(d, { card_id: card.id, description: 'TV', category: 'lazer', total_cents: 30_000, installments: 3, occurred_on: TODAY })
    L.createBill(d, { name: 'Curso', amount_cents: 8_000, due_day: 12, category: 'educação', start_month: '2026-12', end_month: '2027-03' })
    P.createDebt(d, { name: 'Moto', kind: 'financiamento', balance_cents: 60_000, monthly_rate_bp: 0, payment_cents: 12_000, due_day: 12, start_month: '2026-12' })
    const line = P.freedomLine(d, TODAY)
    const marks = milestones(line)
    expect(marks.map((m) => [m.month, m.events.map((e) => e.label), m.freed_cents, m.freed_so_far_cents])).toEqual([
      ['2027-04', ['TV', 'Curso'], 18_000, 18_000], ['2027-05', ['Moto'], 12_000, 30_000],
    ])
    expect(marks.map((m) => m.progress)).toEqual([0.6, 1])
    expect(freeMonth(line)).toBe('2027-05')
    expect(freeMonth(P.freedomLine(emptyData(), TODAY))).toBeNull()
  })

  it('conta com fim: o mês já pago sai do que falta, o atrasado continua', () => {
    const { d, bank } = base()
    L.createBill(d, { name: 'Curso', amount_cents: 8_000, due_day: 12, category: 'educação', start_month: '2026-11', end_month: '2027-01' })
    L.ensureMonth(d, '2026-11')
    L.ensureMonth(d, '2026-12')
    expect(P.freedomLine(d, TODAY)).toMatchObject({ total_remaining_cents: 24_000, events: [{ remaining_count: 3 }] })
    for (const o of d.bill_occurrences) L.billAction(d, o.id, 'pay', { paid_on: TODAY, account_id: bank.id })
    const line = P.freedomLine(d, TODAY)
    expect(line).toMatchObject({ total_remaining_cents: 8_000, events: [{ label: 'Curso', remaining_count: 1, free_from: '2027-02' }] })
    expect(line.months.slice(0, 3).map((m) => m.committed_cents)).toEqual([0, 8_000, 0])
  })
})

describe('compras parceladas', () => {
  it('a confirmação diz exatamente quantas parcelas saem', () => {
    const { d, card } = base()
    L.createInstallments(d, { card_id: card.id, description: 'TV', category: 'lazer', total_cents: 60_000, installments: 6, occurred_on: '2026-10-10' })
    const [group] = P.listInstallmentGroups(d, TODAY)
    const count = futureInstallments(group, L.listCards(d, TODAY)[0], TODAY)
    expect(L.deleteInstallments(d, group.group, 'future', TODAY)).toBe(count)
    expect(count).toBe(3)
  })

  it('mostra as mesmas parcelas que a Linha da liberdade, e só a fatura paga sai da conta', () => {
    const { d, card, bank } = base()
    L.createInstallments(d, { card_id: card.id, description: 'TV', category: 'lazer', total_cents: 60_000, installments: 6, occurred_on: '2026-10-10' })
    const left = () => { const [g] = P.listInstallmentGroups(d, TODAY); return { remaining_count: g.left_count, remaining_cents: g.left_cents } }
    expect(left()).toEqual({ remaining_count: 6, remaining_cents: 60_000 })
    expect(P.freedomLine(d, TODAY).events[0]).toMatchObject(left())
    const first = L.listCards(d, TODAY)[0].invoices.map((i) => i.invoice_month).sort()[0]
    L.payInvoice(d, card.id, { invoice_month: first, amount_cents: 10_000, paid_on: TODAY, account_id: bank.id })
    expect(left()).toEqual({ remaining_count: 5, remaining_cents: 50_000 })
    expect(P.freedomLine(d, TODAY).events[0]).toMatchObject(left())
  })
})

describe('metas e limites', () => {
  it('diz se a meta chega no prazo', () => {
    const { d } = base()
    const goal = (extra: object) => {
      d.goals = []
      P.createGoal(d, { name: 'Viagem', target_cents: 100_000, ...extra })
      return goalPace(P.listGoals(d, TODAY)[0])
    }
    expect(goal({})).toEqual({ kind: 'no_plan', needed_cents: null })
    expect(goal({ deadline: '2027-03' })).toEqual({ kind: 'no_plan', needed_cents: 25_000 })
    expect(goal({ deadline: '2027-03', monthly_cents: 25_000 })).toEqual({ kind: 'on_time', month: '2027-03' })
    expect(goal({ deadline: '2027-03', monthly_cents: 10_000 })).toEqual({ kind: 'late', month: '2027-09', needed_cents: 25_000 })
    const [g] = d.goals
    P.addGoalEntry(d, g.id, { amount_cents: 100_000, occurred_on: TODAY })
    expect(goalPace(P.listGoals(d, TODAY)[0])).toEqual({ kind: 'done' })
  })

  it('avisa a 80% e a 100% sem culpar', () => {
    const { d, bank } = base()
    P.setLimit(d, { category: 'lazer', amount_cents: 10_000 })
    const after = (cents: number) => {
      L.createTransaction(d, { type: 'expense', amount_cents: cents, description: 'x', category: 'lazer', occurred_on: TODAY, account_id: bank.id })
      return limitStatus(P.limitUsage(d, '2026-12')[0], formatBRL)
    }
    expect(after(5_000)).toEqual({ tone: 'accent', text: 'Restam R$ 50,00' })
    expect(after(3_000)).toEqual({ tone: 'warning', text: 'Perto do limite: restam R$ 20,00' })
    expect(after(2_000)).toEqual({ tone: 'warning', text: 'Chegou no limite' })
    expect(after(500)).toEqual({ tone: 'negative', text: 'Passou R$ 5,00 do limite' })
  })
})
