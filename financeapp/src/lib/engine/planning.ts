/**
 * Planejamento: dívidas, metas, limites, "Livre até o salário", "Posso comprar?"
 * e "Linha da liberdade".
 *
 * Tudo é estimativa feita com o que a pessoa cadastrou. As funções devolvem
 * também os itens usados na conta, para a tela mostrar de onde veio o número.
 */
import { AppError } from '../errors'
import {
  addDays, addMonths, dateInMonth, dayOfMonth, daysBetween, monthDiff, monthEnd, monthKey, monthStart, todayLocal,
  type ISODate, type MonthKey,
} from '../dates'
import { invoiceDates, invoiceMonthFor } from '../invoice'
import * as v from '../validation'
import {
  balancesAsOf, find, listCards, missingOccurrences, parse, pushTransaction, splitInstallments,
} from './ledger'
import { newId, type DebtRow, type GoalRow, type TransactionRow, type VaultData } from './schema'

const now = () => new Date().toISOString()
const sum = (values: Iterable<number>) => {
  let total = 0
  for (const value of values) total += value
  return total
}
const sumOf = <T>(rows: T[], pick: (row: T) => number) => sum(rows.map(pick))
const later = (a: MonthKey, b: MonthKey) => (a > b ? a : b)

// Dívidas ----------------------------------------------------------------------------------
/** Teto da simulação: 50 anos. */
const MAX_MONTHS = 600

export const monthlyInterest = (balanceCents: number, rateBp: number) => Math.round((balanceCents * rateBp) / 10_000)

export interface DebtInstallment {
  month: MonthKey
  due_on: ISODate
  amount_cents: number
  interest_cents: number
  balance_after_cents: number
}

export interface DebtSchedule {
  installments: DebtInstallment[]
  /** A parcela não cobre nem os juros: a dívida só cresce. */
  never_ends: boolean
  total_interest_cents: number
  ends_on: MonthKey | null
}

function paidDebtMonths(data: VaultData): Map<string, Set<MonthKey>> {
  const out = new Map<string, Set<MonthKey>>()
  for (const t of data.transactions) {
    if (!t.debt_id || !t.debt_month) continue
    out.set(t.debt_id, (out.get(t.debt_id) ?? new Set()).add(t.debt_month))
  }
  return out
}

export function debtSchedule(debt: DebtRow, paid: Set<MonthKey> = new Set()): DebtSchedule {
  const installments: DebtInstallment[] = []
  let balance = debt.balance_cents
  let month = debt.start_month
  let interestTotal = 0
  const never = (interest: number) => interest > 0 && debt.payment_cents <= interest
  while (balance > 0 && installments.length < MAX_MONTHS) {
    if (paid.has(month)) {
      month = addMonths(month, 1)
      continue
    }
    const interest = monthlyInterest(balance, debt.monthly_rate_bp)
    const amount = Math.min(debt.payment_cents, balance + interest)
    if (never(interest)) {
      // Mostra ao menos as próximas parcelas, para elas entrarem nas contas do mês.
      for (let i = 0; i < 60; i++) {
        const m = addMonths(month, i)
        installments.push({ month: m, due_on: dateInMonth(m, debt.due_day), amount_cents: amount, interest_cents: interest, balance_after_cents: balance })
      }
      return { installments, never_ends: true, total_interest_cents: 0, ends_on: null }
    }
    balance = balance + interest - amount
    interestTotal += interest
    installments.push({ month, due_on: dateInMonth(month, debt.due_day), amount_cents: amount, interest_cents: interest, balance_after_cents: balance })
    month = addMonths(month, 1)
  }
  const ended = balance === 0
  return {
    installments,
    never_ends: !ended,
    total_interest_cents: ended ? interestTotal : 0,
    ends_on: ended ? (installments[installments.length - 1]?.month ?? null) : null,
  }
}

const activeDebts = (data: VaultData) => data.debts.filter((d) => !d.archived && d.balance_cents > 0)

export function listDebts(data: VaultData, today: ISODate = todayLocal()) {
  const paid = paidDebtMonths(data)
  const month = monthKey(today)
  return [...data.debts]
    .sort((a, b) => Number(a.archived) - Number(b.archived) || Number(a.balance_cents === 0) - Number(b.balance_cents === 0) || a.created_at.localeCompare(b.created_at))
    .map((debt) => {
      const payments = data.transactions
        .filter((t) => t.debt_id === debt.id)
        .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at))
      const schedule = debtSchedule(debt, paid.get(debt.id))
      return {
        ...debt,
        schedule,
        next: schedule.installments[0] ?? null,
        paid_this_month: paid.get(debt.id)?.has(month) ?? false,
        overdue_count: schedule.installments.filter((i) => i.due_on < today).length,
        paid_total_cents: sumOf(payments, (p) => p.amount_cents),
        payments,
      }
    })
}
export type DebtView = ReturnType<typeof listDebts>[number]

export function createDebt(data: VaultData, input: unknown): DebtRow {
  const value = parse(v.debtCreateSchema, input)
  if (value.account_id) find(data.accounts, value.account_id, 'Conta não encontrada.')
  const row: DebtRow = { ...value, id: newId(), account_id: value.account_id ?? null, archived: false, created_at: now() }
  data.debts.push(row)
  return row
}

export function updateDebt(data: VaultData, id: string, input: unknown): DebtRow {
  const row = find(data.debts, id, 'Dívida não encontrada.')
  const value = parse(v.debtUpdateSchema, input)
  if (value.account_id) find(data.accounts, value.account_id, 'Conta não encontrada.')
  return Object.assign(row, value, { account_id: value.account_id === undefined ? row.account_id : value.account_id })
}

/** Apaga o cadastro; os pagamentos já feitos continuam como gastos no histórico. */
export function deleteDebt(data: VaultData, id: string) {
  find(data.debts, id, 'Dívida não encontrada.')
  for (const t of data.transactions) {
    if (t.debt_id === id) Object.assign(t, { debt_id: null, debt_month: null, debt_interest_cents: null })
  }
  data.debts = data.debts.filter((d) => d.id !== id)
}

/** Paga a parcela do mês (juros entram, parcela sai) ou amortiza um valor extra. */
export function payDebt(data: VaultData, id: string, input: unknown): TransactionRow {
  const debt = find(data.debts, id, 'Dívida não encontrada.')
  const value = parse(v.debtPaymentSchema, input)
  find(data.accounts, value.account_id, 'Conta não encontrada.')
  if (debt.balance_cents === 0) throw new AppError('conflict', 'Esta dívida já está quitada.')
  if (!value.extra && data.transactions.some((t) => t.debt_id === id && t.debt_month === value.month)) {
    throw new AppError('conflict', 'A parcela deste mês já está paga.')
  }
  const interest = value.extra ? 0 : monthlyInterest(debt.balance_cents, debt.monthly_rate_bp)
  const owed = debt.balance_cents + interest
  const amount = value.amount_cents ?? Math.min(debt.payment_cents, owed)
  if (amount > owed) {
    throw new AppError('validation', 'O valor é maior do que falta pagar.', { amount_cents: 'Maior do que falta pagar' })
  }
  debt.balance_cents = owed - amount
  return pushTransaction(data, {
    type: 'expense', amount_cents: amount, category: 'dívidas', occurred_on: value.paid_on, account_id: value.account_id,
    description: value.extra ? `Amortização: ${debt.name}` : debt.name, debt_id: id,
    debt_month: value.extra ? null : value.month, debt_interest_cents: interest,
  })
}

export interface PayoffPlan { months: number; interest_cents: number; order: string[]; finished: boolean }

/**
 * Compara duas ordens de quitação com o mesmo dinheiro por mês: a parcela que
 * acaba vai para a próxima dívida da fila.
 *  - avalanche: maior juro primeiro (paga menos juros);
 *  - bola de neve: menor saldo primeiro (acaba com a primeira dívida antes).
 */
export function payoffPlans(data: VaultData, extraCents = 0): { avalanche: PayoffPlan; snowball: PayoffPlan } | null {
  const debts = activeDebts(data)
  if (debts.length === 0) return null
  const simulate = (order: DebtRow[]): PayoffPlan => {
    const left = order.map((d) => ({ id: d.id, balance: d.balance_cents, rate: d.monthly_rate_bp }))
    const budget = sumOf(order, (d) => d.payment_cents) + extraCents
    const minimum = new Map(order.map((d) => [d.id, d.payment_cents]))
    const done: string[] = []
    let interestTotal = 0
    let months = 0
    while (left.some((d) => d.balance > 0) && months < MAX_MONTHS) {
      months++
      let money = budget
      for (const d of left) {
        if (d.balance === 0) continue
        const interest = monthlyInterest(d.balance, d.rate)
        interestTotal += interest
        const pay = Math.min(minimum.get(d.id) ?? 0, d.balance + interest)
        d.balance += interest - pay
        money -= pay
      }
      for (const d of left) {
        const pay = Math.min(money, d.balance)
        d.balance -= pay
        money -= pay
        if (d.balance === 0 && !done.includes(d.id)) done.push(d.id)
      }
    }
    return { months, interest_cents: interestTotal, order: done, finished: left.every((d) => d.balance === 0) }
  }
  return {
    avalanche: simulate([...debts].sort((a, b) => b.monthly_rate_bp - a.monthly_rate_bp || a.balance_cents - b.balance_cents)),
    snowball: simulate([...debts].sort((a, b) => a.balance_cents - b.balance_cents || b.monthly_rate_bp - a.monthly_rate_bp)),
  }
}

// Metas --------------------------------------------------------------------------------------
const SPENDABLE_TYPES: readonly string[] = ['corrente', 'carteira']
const spendableAccounts = (data: VaultData) => data.accounts.filter((a) => !a.archived && SPENDABLE_TYPES.includes(a.type))

export function listGoals(data: VaultData, today: ISODate = todayLocal()) {
  const month = monthKey(today)
  const spendable = new Set(spendableAccounts(data).map((a) => a.id))
  return [...data.goals]
    .sort((a, b) => Number(a.archived) - Number(b.archived) || a.created_at.localeCompare(b.created_at))
    .map((goal) => {
      const entries = data.goal_entries
        .filter((e) => e.goal_id === goal.id)
        .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at))
      const saved = Math.max(0, sumOf(entries, (e) => e.amount_cents))
      const missing = Math.max(0, goal.target_cents - saved)
      const contributed = Math.max(0, sumOf(entries.filter((e) => monthKey(e.occurred_on) === month), (e) => e.amount_cents))
      const planned = goal.archived ? 0 : Math.min(goal.monthly_cents, missing + contributed)
      const months = goal.monthly_cents > 0 ? Math.ceil(missing / goal.monthly_cents) : null
      return {
        ...goal,
        entries,
        saved_cents: saved,
        missing_cents: missing,
        percent: Math.min(100, Math.floor((saved / goal.target_cents) * 100)),
        pending_this_month_cents: Math.max(0, planned - contributed),
        /** Guardado dentro de uma conta do dia a dia: precisa sair do "livre". */
        reserved_cents: !goal.archived && (goal.account_id === null || spendable.has(goal.account_id)) ? saved : 0,
        reaches_on: missing === 0 || months === null || months > MAX_MONTHS ? null : addMonths(month, Math.max(0, months - (contributed > 0 ? 0 : 1))),
        /** Quanto guardar por mês para chegar na data. */
        needed_monthly_cents: goal.deadline && missing > 0 ? Math.ceil(missing / Math.max(1, monthDiff(month, goal.deadline) + (contributed > 0 ? 0 : 1))) : null,
      }
    })
}
export type GoalView = ReturnType<typeof listGoals>[number]

export function createGoal(data: VaultData, input: unknown): GoalRow {
  const value = parse(v.goalCreateSchema, input)
  if (value.account_id) find(data.accounts, value.account_id, 'Conta não encontrada.')
  const row: GoalRow = { ...value, id: newId(), deadline: value.deadline ?? null, account_id: value.account_id ?? null, archived: false, created_at: now() }
  data.goals.push(row)
  return row
}

export function updateGoal(data: VaultData, id: string, input: unknown): GoalRow {
  const row = find(data.goals, id, 'Meta não encontrada.')
  // Só os campos enviados: os padrões do cadastro não podem apagar o que já existe.
  const sent = new Set(Object.keys((input ?? {}) as object))
  const value = Object.fromEntries(Object.entries(parse(v.goalUpdateSchema, input)).filter(([key]) => sent.has(key)))
  if (value.account_id) find(data.accounts, value.account_id as string, 'Conta não encontrada.')
  return Object.assign(row, value)
}

export function deleteGoal(data: VaultData, id: string) {
  find(data.goals, id, 'Meta não encontrada.')
  data.goals = data.goals.filter((g) => g.id !== id)
  data.goal_entries = data.goal_entries.filter((e) => e.goal_id !== id)
}

/** Guarda (valor positivo) ou retira (negativo) dinheiro da meta. */
export function addGoalEntry(data: VaultData, goalId: string, input: unknown) {
  find(data.goals, goalId, 'Meta não encontrada.')
  const value = parse(v.goalEntrySchema, input)
  const saved = sumOf(data.goal_entries.filter((e) => e.goal_id === goalId), (e) => e.amount_cents)
  if (saved + value.amount_cents < 0) {
    throw new AppError('validation', 'Não dá para retirar mais do que está guardado.', { amount_cents: 'Maior do que o guardado' })
  }
  data.goal_entries.push({ ...value, id: newId(), goal_id: goalId, created_at: now() })
}

export function deleteGoalEntry(data: VaultData, id: string) {
  find(data.goal_entries, id)
  data.goal_entries = data.goal_entries.filter((e) => e.id !== id)
}

// Limites por categoria ------------------------------------------------------------------------
export function setLimit(data: VaultData, input: unknown) {
  const { category, amount_cents } = parse(v.limitSchema, input)
  data.limits = data.limits.filter((l) => l.category !== category)
  if (amount_cents !== null) data.limits.push({ category, amount_cents })
}

export function limitUsage(data: VaultData, month: MonthKey) {
  const from = monthStart(month)
  const to = monthEnd(month)
  return data.limits
    .map((limit) => {
      const spent = sumOf(
        data.transactions.filter((t) => t.type === 'expense' && t.category === limit.category && t.occurred_on >= from && t.occurred_on <= to),
        (t) => t.amount_cents,
      )
      const percent = Math.round((spent / limit.amount_cents) * 100)
      return { ...limit, spent_cents: spent, left_cents: limit.amount_cents - spent, percent, status: percent > 100 ? 'over' as const : percent >= 80 ? 'near' as const : 'ok' as const }
    })
    .sort((a, b) => b.percent - a.percent)
}
export type LimitUsage = ReturnType<typeof limitUsage>[number]

// O que ainda vai vencer --------------------------------------------------------------------------
export interface Due {
  kind: 'bill' | 'invoice' | 'debt' | 'goal' | 'reserved' | 'scheduled'
  id: string
  label: string
  due_on: ISODate | null
  amount_cents: number
}

/** Contas fixas pendentes de um mês, inclusive as que ainda não foram geradas. */
function pendingBills(data: VaultData, month: MonthKey): Due[] {
  const names = new Map(data.recurring_bills.map((b) => [b.id, b.name]))
  const saved = data.bill_occurrences.filter((o) => o.month === month && o.status === 'pending')
  const projected = missingOccurrences(data, month).bills.map((o) => ({ ...o, id: `${o.recurring_bill_id}:${month}` }))
  return [...saved, ...projected].map((o) => ({
    kind: 'bill' as const, id: o.id, label: names.get(o.recurring_bill_id) ?? 'Conta', due_on: o.due_on, amount_cents: o.amount_cents,
  }))
}

function pendingIncomes(data: VaultData, month: MonthKey) {
  const names = new Map(data.recurring_incomes.map((i) => [i.id, i.name]))
  const saved = data.income_occurrences.filter((o) => o.month === month && o.status === 'pending')
  const projected = missingOccurrences(data, month).incomes.map((o) => ({ ...o, id: `${o.recurring_income_id}:${month}` }))
  return [...saved, ...projected].map((o) => ({
    id: o.id, label: names.get(o.recurring_income_id) ?? 'Renda', expected_on: o.expected_on, amount_cents: o.amount_cents,
  }))
}

function overdueBills(data: VaultData, before: MonthKey): Due[] {
  const names = new Map(data.recurring_bills.map((b) => [b.id, b.name]))
  return data.bill_occurrences.filter((o) => o.status === 'pending' && o.month < before).map((o) => ({
    kind: 'bill' as const, id: o.id, label: names.get(o.recurring_bill_id) ?? 'Conta', due_on: o.due_on, amount_cents: o.amount_cents,
  }))
}

function unpaidInvoices(data: VaultData, today: ISODate): Due[] {
  return listCards(data, today).flatMap((card) =>
    card.invoices.filter((i) => i.remaining_cents > 0).map((i) => ({
      kind: 'invoice' as const, id: `${card.id}:${i.invoice_month}`, label: `Fatura ${card.name}`, due_on: i.due_on, amount_cents: i.remaining_cents,
    })))
}

function unpaidDebts(data: VaultData): Due[] {
  const paid = paidDebtMonths(data)
  return activeDebts(data).flatMap((d) =>
    debtSchedule(d, paid.get(d.id)).installments.map((i) => ({
      kind: 'debt' as const, id: `${d.id}:${i.month}`, label: d.name, due_on: i.due_on, amount_cents: i.amount_cents,
    })))
}

/** Saídas já lançadas com data futura nas contas do dia a dia. */
function scheduledOutflows(data: VaultData, today: ISODate): Due[] {
  const spendable = new Set(spendableAccounts(data).map((a) => a.id))
  return data.transactions
    .filter((t) =>
      t.occurred_on > today && t.account_id !== null && spendable.has(t.account_id) &&
      (t.type === 'expense' || (t.type === 'transfer' && !(t.transfer_account_id && spendable.has(t.transfer_account_id)))))
    .map((t) => ({ kind: 'scheduled' as const, id: t.id, label: t.description, due_on: t.occurred_on, amount_cents: t.amount_cents }))
}

/** Tudo que vence de hoje até `days` dias à frente, mais o que está atrasado. */
export function upcomingDues(data: VaultData, today: ISODate = todayLocal(), days = 30): Due[] {
  const until = addDays(today, days)
  const month = monthKey(today)
  const months = Array.from({ length: monthDiff(month, monthKey(until)) + 1 }, (_, i) => addMonths(month, i))
  return [...overdueBills(data, month), ...months.flatMap((m) => pendingBills(data, m)), ...unpaidInvoices(data, today), ...unpaidDebts(data)]
    .filter((d) => d.due_on !== null && d.due_on <= until)
    .sort((a, b) => (a.due_on ?? '').localeCompare(b.due_on ?? ''))
}

/** O que já venceu e não foi pago: contas fixas, faturas e parcelas de dívida. */
export const overdueDues = (data: VaultData, today: ISODate = todayLocal()): Due[] =>
  upcomingDues(data, today, 0).filter((d) => d.due_on !== null && d.due_on < today)

/**
 * Conta ou renda fixa em aberto, com o mesmo valor e em data próxima. Quem lança à
 * mão algo assim costuma estar pagando essa conta, e ela seria contada duas vezes.
 */
export function pendingMatch(
  data: VaultData, entry: { type: 'expense' | 'income'; amount_cents: number; occurred_on: ISODate }, days = 5,
): { kind: 'bill' | 'income'; label: string } | null {
  const [from, to] = [addDays(entry.occurred_on, -days), addDays(entry.occurred_on, days)]
  const near = (on: ISODate | null, cents: number) => cents === entry.amount_cents && on !== null && on >= from && on <= to
  for (const month of new Set([monthKey(from), monthKey(to)])) {
    const found = entry.type === 'expense'
      ? pendingBills(data, month).find((b) => near(b.due_on, b.amount_cents))
      : pendingIncomes(data, month).find((i) => near(i.expected_on, i.amount_cents))
    if (found) return { kind: entry.type === 'expense' ? 'bill' : 'income', label: found.label }
  }
  return null
}

// Livre até o salário -------------------------------------------------------------------------------
const roundUp = (cents: number, step: number) => Math.ceil(cents / step) * step
const roundDown = (cents: number, step: number) => Math.floor(cents / step) * step

export function nextPayday(data: VaultData, today: ISODate) {
  const month = monthKey(today)
  const incomes = [0, 1, 2, 3].flatMap((i) => pendingIncomes(data, addMonths(month, i)))
  const next = incomes.filter((i) => i.expected_on > today).sort((a, b) => a.expected_on.localeCompare(b.expected_on))[0]
  // Sem renda cadastrada, a conta vai até o fim do mês.
  return next
    ? { date: next.expected_on, label: next.label, assumed: false }
    : { date: addDays(monthEnd(month), 1), label: null, assumed: true }
}

/**
 * Quanto dá para gastar até o próximo salário sem deixar conta para trás:
 * dinheiro nas contas do dia a dia, menos tudo que vence antes do salário,
 * menos o que já está guardado para metas. Sai como faixa, com uma folga.
 */
export function freeUntilPayday(data: VaultData, today: ISODate = todayLocal()) {
  const month = monthKey(today)
  const payday = nextPayday(data, today)
  const balances = balancesAsOf(data, today)
  const spendable = sumOf(spendableAccounts(data), (a) => balances.get(a.id) ?? 0)
  const goals = listGoals(data, today).filter((g) => !g.archived)
  const invoices = unpaidInvoices(data, today)
  const before = (d: Due) => d.due_on !== null && d.due_on < payday.date
  const months = Array.from({ length: monthDiff(month, monthKey(payday.date)) + 1 }, (_, i) => addMonths(month, i))

  const items: Due[] = [
    ...[...overdueBills(data, month), ...months.flatMap((m) => pendingBills(data, m)), ...invoices, ...unpaidDebts(data), ...scheduledOutflows(data, today)]
      .filter(before)
      .sort((a, b) => (a.due_on ?? '').localeCompare(b.due_on ?? '')),
    ...goals.filter((g) => g.pending_this_month_cents > 0)
      .map((g) => ({ kind: 'goal' as const, id: g.id, label: `Guardar para ${g.name}`, due_on: null, amount_cents: g.pending_this_month_cents })),
    ...goals.filter((g) => g.reserved_cents > 0)
      .map((g) => ({ kind: 'reserved' as const, id: g.id, label: `Já guardado para ${g.name}`, due_on: null, amount_cents: g.reserved_cents })),
  ]
  const commitments = sumOf(items, (i) => i.amount_cents)
  const max = spendable - commitments
  const margin = data.settings.safety_margin_cents ?? Math.max(2_000, roundUp(commitments * 0.05, 1_000))
  const min = max - margin
  const days = Math.max(1, daysBetween(today, payday.date))
  return {
    today,
    payday: payday.date,
    payday_label: payday.label,
    payday_assumed: payday.assumed,
    days,
    spendable_cents: spendable,
    items,
    commitments_cents: commitments,
    margin_cents: margin,
    margin_auto: data.settings.safety_margin_cents === null,
    min_cents: min,
    max_cents: max,
    /** Faixa arredondada para mostrar: exatidão demais convida a gastar até o último centavo. */
    range: { low: Math.max(0, roundDown(min, 1_000)), high: Math.max(0, roundDown(max, 1_000)) },
    per_day_cents: Math.max(0, roundDown(min / days, 100)),
    status: max < 0 ? 'short' as const : min < 0 ? 'tight' as const : 'ok' as const,
    short_by_cents: Math.max(0, -max),
    /** Rendas que já deviam ter caído e ainda não foram marcadas como recebidas. */
    unconfirmed_incomes: [addMonths(month, -1), month].flatMap((m) => pendingIncomes(data, m)).filter((i) => i.expected_on <= today && i.expected_on >= addDays(today, -31)),
    /** Fatura que já existe, mas só vence depois do salário. */
    later_invoices_cents: sumOf(invoices.filter((i) => !before(i) && i.due_on !== null && i.due_on <= addDays(payday.date, 31)), (i) => i.amount_cents),
  }
}
export type FreeUntilPayday = ReturnType<typeof freeUntilPayday>

// Projeção mês a mês -----------------------------------------------------------------------------------
const isVariable = (t: TransactionRow) =>
  t.type === 'expense' && t.category !== 'ajuste' && !t.bill_occurrence_id && !t.debt_id && !t.installment_group

/** Média do gasto variável (fora contas fixas, dívidas e parcelas) dos últimos 3 meses fechados. */
export function typicalVariableSpending(data: VaultData, month: MonthKey): number | null {
  const byMonth = new Map<MonthKey, number>()
  for (const t of data.transactions) {
    const m = monthKey(t.occurred_on)
    if (m >= month || m < addMonths(month, -3)) continue
    byMonth.set(m, (byMonth.get(m) ?? 0) + (isVariable(t) ? t.amount_cents : 0))
  }
  return byMonth.size > 0 ? Math.round(sum(byMonth.values()) / byMonth.size) : null
}

export interface ProjectedMonth {
  month: MonthKey
  income_cents: number
  bills_cents: number
  invoices_cents: number
  debts_cents: number
  goals_cents: number
  variable_cents: number
  /** Dinheiro que sobra no fim do mês, somando o que veio dos meses anteriores. */
  balance_cents: number
}

/** O menor saldo de um dia: o que vence sai antes de o dinheiro do mesmo dia entrar. */
export interface ProjectedDay { on: ISODate; low_cents: number }

/**
 * Projeta mês a mês e dia a dia. O fim do mês sozinho engana: com salário no dia 28 e
 * aluguel no dia 5, o mês fecha bem e mesmo assim o dinheiro acaba no meio dele.
 */
function project(data: VaultData, count: number, today: ISODate): { months: ProjectedMonth[]; days: ProjectedDay[] } {
  const first = monthKey(today)
  const last = monthEnd(addMonths(first, count - 1))
  const months: ProjectedMonth[] = Array.from({ length: count }, (_, i) => ({
    month: addMonths(first, i), income_cents: 0, bills_cents: 0, invoices_cents: 0, debts_cents: 0, goals_cents: 0, variable_cents: 0, balance_cents: 0,
  }))
  const flow = Array.from({ length: daysBetween(today, last) + 1 }, () => ({ out: 0, in: 0 }))
  const move = (kind: 'income' | 'bills' | 'invoices' | 'debts' | 'goals' | 'variable', cents: number, date: ISODate | null, month?: MonthKey) => {
    // O que está atrasado, ou sem data, pesa hoje.
    const on = date === null || date < today ? today : date
    const row = months[monthDiff(first, month ?? monthKey(on))]
    if (row) row[`${kind}_cents`] += cents
    const day = flow[daysBetween(today, on)]
    if (day) day[kind === 'income' ? 'in' : 'out'] += cents
  }

  for (const d of overdueBills(data, first)) move('bills', d.amount_cents, d.due_on)
  for (const d of unpaidInvoices(data, today)) move('invoices', d.amount_cents, d.due_on)
  for (const d of unpaidDebts(data)) move('debts', d.amount_cents, d.due_on)
  for (const d of scheduledOutflows(data, today)) move('bills', d.amount_cents, d.due_on)
  const payday = nextPayday(data, today).date
  for (const { month } of months) {
    for (const d of pendingBills(data, month)) move('bills', d.amount_cents, d.due_on)
    // Renda que já devia ter caído e não foi marcada: não ajuda antes do próximo salário, como no "Livre".
    for (const i of pendingIncomes(data, month)) move('income', i.amount_cents, i.expected_on <= today ? payday : i.expected_on, month)
  }

  const goals = listGoals(data, today).filter((g) => !g.archived)
  for (const g of goals) {
    let left = g.missing_cents
    months.forEach(({ month }, i) => {
      const put = Math.min(left, i === 0 ? g.pending_this_month_cents : g.monthly_cents)
      left -= put
      // Neste mês o "Livre" já separa o valor da meta; nos outros, há até o fim do mês para guardar.
      if (put > 0) move('goals', put, i === 0 ? today : monthEnd(month))
    })
  }

  const typical = typicalVariableSpending(data, first) ?? 0
  const spentNow = sumOf(data.transactions.filter((t) => isVariable(t) && monthKey(t.occurred_on) === first), (t) => t.amount_cents)
  months.forEach(({ month }, i) => {
    const total = i === 0 ? Math.max(0, typical - spentNow) : typical
    if (total === 0) return
    // Mercado e transporte saem um pouco por dia, e não tudo de uma vez.
    const from = i === 0 ? today : monthStart(month)
    const days = daysBetween(from, monthEnd(month)) + 1
    const until = (n: number) => Math.round((total * n) / days)
    for (let n = 0; n < days; n++) move('variable', until(n + 1) - until(n), addDays(from, n))
  })

  const balances = balancesAsOf(data, today)
  const start = sumOf(spendableAccounts(data), (a) => balances.get(a.id) ?? 0) - sumOf(goals, (g) => g.reserved_cents)
  let balance = start
  for (const m of months) {
    balance += m.income_cents - m.bills_cents - m.invoices_cents - m.debts_cents - m.goals_cents - m.variable_cents
    m.balance_cents = balance
  }
  let cash = start
  const days = flow.map((day, i) => {
    const low_cents = cash - day.out
    cash = low_cents + day.in
    return { on: addDays(today, i), low_cents }
  })
  return { months, days }
}

export const projectMonths = (data: VaultData, count: number, today: ISODate = todayLocal()): ProjectedMonth[] =>
  project(data, count, today).months

// Posso comprar? ------------------------------------------------------------------------------------------
export interface PurchaseTest {
  total_cents: number
  installments: number
  /** Sem cartão = sai da conta: à vista hoje ou, parcelado, uma parcela por mês. */
  card_id: string | null
  on?: ISODate
}

export type Verdict = 'cabe' | 'apertado' | 'nao_cabe'
const HORIZON_MAX = 60

export function canBuy(data: VaultData, test: PurchaseTest, today: ISODate = todayLocal()) {
  const on = test.on ?? today
  const card = test.card_id ? find(data.credit_cards, test.card_id, 'Cartão não encontrado.') : null
  const first = monthKey(today)
  const free = freeUntilPayday(data, today)
  const startMonth = card ? invoiceMonthFor(on, card) : monthKey(on)
  const base = project(data, HORIZON_MAX + 12, today)
  /** Comprando `delay` meses depois, no mesmo dia do mês. */
  const buyDay = (delay: number) => (delay === 0 ? on : dateInMonth(addMonths(monthKey(on), delay), dayOfMonth(on)))
  const dueDay = (n: number) => (card ? invoiceDates(addMonths(startMonth, n), card).dueOn : buyDay(n))

  const evaluate = (installments: number, delay: number) => {
    const amounts = splitInstallments(test.total_cents, installments)
    const start = monthDiff(first, startMonth) + delay
    const length = Math.min(HORIZON_MAX, Math.max(12, start + installments))
    const payments = new Map(amounts.map((cents, i) => [dueDay(delay + i), cents]))
    const months = base.months.slice(0, length).map((m, i) => ({
      ...m, payment_cents: amounts[i - start] ?? 0, after_cents: 0,
      /** O menor saldo do mês, sem e com a compra. */
      lowest_cents: Number.POSITIVE_INFINITY, lowest_after_cents: Number.POSITIVE_INFINITY,
    }))
    const bought = buyDay(delay)
    let paid = 0
    let worst = { on: bought, balance_cents: Number.POSITIVE_INFINITY }
    for (const day of base.days) {
      const m = months[monthDiff(first, monthKey(day.on))]
      if (!m) break
      paid += payments.get(day.on) ?? 0
      const after = day.low_cents - paid
      m.lowest_cents = Math.min(m.lowest_cents, day.low_cents)
      m.lowest_after_cents = Math.min(m.lowest_after_cents, after)
      m.after_cents = m.balance_cents - paid
      // Conta desde o dia da compra: um aperto que vem antes do primeiro pagamento também importa.
      if (day.on >= bought && after < worst.balance_cents) worst = { on: day.on, balance_cents: after }
    }
    const verdict: Verdict = worst.balance_cents < 0 ? 'nao_cabe' : worst.balance_cents < free.margin_cents ? 'apertado' : 'cabe'
    return { months, worst, verdict, installment_cents: amounts[0] ?? 0, last_month: addMonths(startMonth, delay + installments - 1) }
  }

  const main = evaluate(test.installments, 0)
  let fitsFrom: MonthKey | null = null
  let fitsWith: number | null = null
  if (main.verdict !== 'cabe') {
    for (let delay = 1; delay <= 12 && fitsFrom === null; delay++) {
      if (evaluate(test.installments, delay).verdict === 'cabe') fitsFrom = addMonths(first, delay)
    }
    for (let n = test.installments + 1; card && n <= 24 && fitsWith === null; n++) {
      if (evaluate(n, 0).verdict === 'cabe') fitsWith = n
    }
  }
  const cardView = card ? listCards(data, today).find((c) => c.id === card.id) : undefined
  const alreadyShort = main.months.find((m) => m.month >= monthKey(on) && m.lowest_cents < 0)
  return {
    verdict: main.verdict,
    installment_cents: main.installment_cents,
    first_month: startMonth,
    last_month: main.last_month,
    months: main.months,
    /** O dia em que sobra menos dinheiro. */
    tightest_on: main.worst.on,
    tightest_balance_cents: main.worst.balance_cents,
    short_by_cents: Math.max(0, -main.worst.balance_cents),
    fits_from: fitsFrom,
    fits_with_installments: fitsWith,
    over_card_limit: cardView ? test.total_cents > cardView.available_cents : false,
    /** Mesmo sem a compra, já falta dinheiro em algum dia deste mês. */
    already_short_month: alreadyShort?.month ?? null,
    has_history: typicalVariableSpending(data, first) !== null,
    has_income: data.recurring_incomes.some((i) => i.active),
  }
}
export type PurchaseResult = ReturnType<typeof canBuy>

// Linha da liberdade --------------------------------------------------------------------------------------------
export interface FreedomEvent {
  kind: 'installment' | 'debt' | 'bill'
  id: string
  label: string
  /** Último mês em que ainda se paga. */
  last_month: MonthKey
  /** Mês em que o dinheiro começa a sobrar. */
  free_from: MonthKey
  monthly_cents: number
  remaining_cents: number
  remaining_count: number
}

/** Quando cada parcela, dívida e conta com data para acabar termina, e quanto passa a sobrar. */
export function freedomLine(data: VaultData, today: ISODate = todayLocal()) {
  const first = monthKey(today)
  const unpaid = new Set(unpaidInvoices(data, today).map((i) => i.id))
  const events: FreedomEvent[] = []
  const load = new Map<MonthKey, number>()
  const addLoad = (month: MonthKey, cents: number) => load.set(later(first, month), (load.get(later(first, month)) ?? 0) + cents)

  const groups = new Map<string, TransactionRow[]>()
  for (const t of data.transactions) {
    if (!t.installment_group || !t.card_id || !t.invoice_month) continue
    // Parcela de fatura que já foi paga não é mais compromisso.
    if (!unpaid.has(`${t.card_id}:${t.invoice_month}`)) continue
    groups.set(t.installment_group, [...(groups.get(t.installment_group) ?? []), t])
  }
  for (const [id, rows] of groups) {
    rows.sort((a, b) => (a.invoice_month ?? '').localeCompare(b.invoice_month ?? ''))
    const last = rows[rows.length - 1]
    const lastMonth = later(first, last.invoice_month as MonthKey)
    rows.forEach((r) => addLoad(r.invoice_month as MonthKey, r.amount_cents))
    events.push({
      kind: 'installment', id, label: last.description, last_month: lastMonth, free_from: addMonths(lastMonth, 1),
      monthly_cents: last.amount_cents, remaining_cents: sumOf(rows, (r) => r.amount_cents), remaining_count: rows.length,
    })
  }

  const endless: Array<{ id: string; label: string; monthly_cents: number }> = []
  const paid = paidDebtMonths(data)
  for (const debt of activeDebts(data)) {
    const schedule = debtSchedule(debt, paid.get(debt.id))
    schedule.installments.forEach((i) => addLoad(i.month, i.amount_cents))
    if (schedule.never_ends || !schedule.ends_on) {
      endless.push({ id: debt.id, label: debt.name, monthly_cents: debt.payment_cents })
      continue
    }
    const lastMonth = later(first, schedule.ends_on)
    events.push({
      kind: 'debt', id: debt.id, label: debt.name, last_month: lastMonth, free_from: addMonths(lastMonth, 1),
      monthly_cents: debt.payment_cents, remaining_cents: sumOf(schedule.installments, (i) => i.amount_cents), remaining_count: schedule.installments.length,
    })
  }

  for (const bill of data.recurring_bills) {
    if (!bill.active || !bill.end_month || bill.end_month < first) continue
    const saved = new Map(data.bill_occurrences.filter((o) => o.recurring_bill_id === bill.id).map((o) => [o.month, o]))
    const start = later(first, bill.start_month)
    const months = Array.from({ length: monthDiff(start, bill.end_month) + 1 }, (_, i) => addMonths(start, i))
    const late = [...saved.values()].filter((o) => o.month < first).map((o) => o.month)
    // Mês já pago ou pulado não é mais compromisso; mês atrasado ainda é.
    const left = [...late, ...months].flatMap((month) => {
      const occurrence = saved.get(month)
      if (occurrence && occurrence.status !== 'pending') return []
      return [{ month, cents: occurrence?.amount_cents ?? bill.amount_cents }]
    })
    if (left.length === 0) continue
    left.forEach((l) => addLoad(l.month, l.cents))
    events.push({
      kind: 'bill', id: bill.id, label: bill.name, last_month: bill.end_month, free_from: addMonths(bill.end_month, 1),
      monthly_cents: bill.amount_cents, remaining_cents: sumOf(left, (l) => l.cents), remaining_count: left.length,
    })
  }

  events.sort((a, b) => a.free_from.localeCompare(b.free_from) || b.monthly_cents - a.monthly_cents)
  const debtEvents = events.filter((e) => e.kind !== 'bill')
  const lastDebt = debtEvents[debtEvents.length - 1]
  const lastEvent = events[events.length - 1]
  const span = lastEvent ? Math.min(HORIZON_MAX, Math.max(12, monthDiff(first, lastEvent.free_from) + 1)) : 12
  let freed = 0
  return {
    today,
    events: events.map((e) => ({ ...e, freed_so_far_cents: (freed += e.monthly_cents) })),
    endless,
    months: Array.from({ length: span }, (_, i) => {
      const month = addMonths(first, i)
      return { month, committed_cents: load.get(month) ?? 0, ends: events.filter((e) => e.last_month === month).map((e) => e.label) }
    }),
    /** Primeiro mês sem nenhuma parcela nem dívida. `null` se não há nenhuma ou se alguma não acaba. */
    debt_free_from: endless.length > 0 ? null : (lastDebt?.free_from ?? null),
    has_commitments: events.length + endless.length > 0,
    total_remaining_cents: sumOf(events, (e) => e.remaining_cents),
    monthly_freed_cents: sumOf(events, (e) => e.monthly_cents),
  }
}
export type FreedomLine = ReturnType<typeof freedomLine>

// Compras parceladas em andamento (tela de Planos) -----------------------------------------------------------------
export function listInstallmentGroups(data: VaultData, today: ISODate = todayLocal()) {
  const groups = new Map<string, TransactionRow[]>()
  for (const t of data.transactions) {
    if (t.installment_group) groups.set(t.installment_group, [...(groups.get(t.installment_group) ?? []), t])
  }
  const unpaid = new Set(unpaidInvoices(data, today).map((i) => i.id))
  return [...groups].map(([group, rows]) => {
    rows.sort((a, b) => (a.installment_number ?? 0) - (b.installment_number ?? 0))
    // Mesma regra da Linha da liberdade: falta a parcela de fatura que ainda não foi paga, inclusive a vencida.
    const left = rows.filter((r) => unpaid.has(`${r.card_id}:${r.invoice_month}`))
    return {
      group, description: rows[0].description, category: rows[0].category, card_id: rows[0].card_id,
      total: rows[0].installment_total ?? rows.length, next_number: left[0]?.installment_number ?? null,
      installment_cents: (left[0] ?? rows[rows.length - 1]).amount_cents, left_count: left.length,
      left_cents: sumOf(left, (r) => r.amount_cents), last_month: rows[rows.length - 1].invoice_month as MonthKey, rows,
    }
  }).sort((a, b) => Number(a.left_count === 0) - Number(b.left_count === 0) || a.last_month.localeCompare(b.last_month))
}
export type InstallmentGroup = ReturnType<typeof listInstallmentGroups>[number]
