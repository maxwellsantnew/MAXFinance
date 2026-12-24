/**
 * Regras do dia a dia: contas, cartões, lançamentos, contas fixas e rendas fixas.
 *
 * Funções puras sobre o documento de dados. As que começam com `list`/`get` só
 * leem; as outras mudam o rascunho recebido de `vault.mutate` (se uma lançar
 * erro, nada é gravado).
 */
import type { z } from 'zod'
import { AppError } from '../errors'
import {
  addMonths, currentMonthKey, dateInMonth, dayOfMonth, monthEnd, monthKey, monthLabel, monthStart, todayLocal,
  type ISODate, type MonthKey,
} from '../dates'
import { availableLimit, buildInvoiceList, invoiceMonthFor, remainingOf, type InvoiceTotals } from '../invoice'
import { billOccurrencesForMonth, incomeOccurrencesForMonth } from '../recurrence'
import type { Account, BillOccurrence, CreditCard, IncomeOccurrence, Transaction, TransactionPage } from '../types'
import * as v from '../validation'
import type { AccountRow, BillOccurrenceRow, CardRow, IncomeOccurrenceRow, TransactionRow, VaultData } from './schema'
import { newId } from './schema'

export const PAGE_SIZE = 30

/** Valida a entrada e transforma os problemas em mensagens por campo. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  const fields: Record<string, string> = {}
  for (const issue of result.error.issues) fields[String(issue.path[0] ?? '_')] ??= issue.message
  throw new AppError('validation', Object.values(fields)[0] ?? 'Confira os dados.', fields)
}

export function find<T extends { id: string }>(rows: T[], id: string | null | undefined, message = 'Item não encontrado.'): T {
  const row = rows.find((r) => r.id === id)
  if (!row) throw new AppError('not_found', message)
  return row
}

const now = () => new Date().toISOString()

function removeWhere<T>(rows: T[], test: (row: T) => boolean) {
  for (let i = rows.length - 1; i >= 0; i--) if (test(rows[i])) rows.splice(i, 1)
}

// Saldos -----------------------------------------------------------------------------
/**
 * Saldo de cada conta no fim do dia `asOf`. O saldo de abertura é o do INÍCIO de
 * opening_date: saldo(D) = abertura - movimento(antes da abertura) + movimento(até D).
 */
export function balancesAsOf(data: VaultData, asOf: ISODate): Map<string, number> {
  const accounts = new Map(data.accounts.map((a) => [a.id, a]))
  const totals = new Map(data.accounts.map((a) => [a.id, a.opening_balance_cents]))
  const move = (accountId: string | null, on: ISODate, delta: number) => {
    const account = accountId ? accounts.get(accountId) : undefined
    if (!account) return
    let change = 0
    if (on < account.opening_date) change -= delta
    if (on <= asOf) change += delta
    if (change !== 0) totals.set(account.id, (totals.get(account.id) ?? 0) + change)
  }
  for (const t of data.transactions) {
    move(t.account_id, t.occurred_on, t.type === 'income' ? t.amount_cents : -t.amount_cents)
    if (t.type === 'transfer') move(t.transfer_account_id, t.occurred_on, t.amount_cents)
  }
  return totals
}

const byArchivedThenCreated = (a: { archived: boolean; created_at: string }, b: { archived: boolean; created_at: string }) =>
  Number(a.archived) - Number(b.archived) || a.created_at.localeCompare(b.created_at)

export function listAccounts(data: VaultData, today: ISODate = todayLocal()): Account[] {
  const balances = balancesAsOf(data, today)
  return [...data.accounts].sort(byArchivedThenCreated).map((a) => ({ ...a, balance_cents: balances.get(a.id) ?? 0 }))
}

// Cartões e faturas --------------------------------------------------------------------
export function invoiceTotals(data: VaultData): Map<string, Map<MonthKey, InvoiceTotals>> {
  const byCard = new Map<string, Map<MonthKey, InvoiceTotals>>()
  for (const t of data.transactions) {
    if (!t.card_id || !t.invoice_month) continue
    const months = byCard.get(t.card_id) ?? new Map<MonthKey, InvoiceTotals>()
    byCard.set(t.card_id, months)
    const totals = months.get(t.invoice_month) ?? { charges_cents: 0, credits_cents: 0, payments_cents: 0 }
    months.set(t.invoice_month, totals)
    if (t.type === 'expense') totals.charges_cents += t.amount_cents
    else if (t.type === 'income') totals.credits_cents += t.amount_cents
    else totals.payments_cents += t.amount_cents
  }
  return byCard
}

export function listCards(data: VaultData, today: ISODate = todayLocal()) {
  const totals = invoiceTotals(data)
  return [...data.credit_cards].sort(byArchivedThenCreated).map((card) => {
    const months = totals.get(card.id) ?? new Map<MonthKey, InvoiceTotals>()
    const invoices = buildInvoiceList(card, months, today)
    const openMonth = invoiceMonthFor(today, card)
    return {
      ...(card as CreditCard),
      available_cents: availableLimit(card.limit_cents, [...months.values()]),
      open_invoice: invoices.find((i) => i.invoice_month === openMonth) ?? null,
      invoices,
    }
  })
}
export type CardWithInvoices = ReturnType<typeof listCards>[number]

// Contas ---------------------------------------------------------------------------------
export function createAccount(data: VaultData, input: unknown): AccountRow {
  const value = parse(v.accountCreateSchema, input)
  const row: AccountRow = { ...value, id: newId(), institution: value.institution ?? null, archived: false, created_at: now() }
  data.accounts.push(row)
  return row
}

export function updateAccount(data: VaultData, id: string, input: unknown): AccountRow {
  const row = find(data.accounts, id, 'Conta não encontrada.')
  const value = parse(v.accountUpdateSchema, input)
  return Object.assign(row, value, { institution: value.institution === undefined ? row.institution : value.institution })
}

export function deleteAccount(data: VaultData, id: string) {
  find(data.accounts, id, 'Conta não encontrada.')
  if (data.transactions.some((t) => t.account_id === id || t.transfer_account_id === id)) {
    throw new AppError('in_use', 'Esta conta tem lançamentos. Arquive a conta em vez de excluir.')
  }
  removeWhere(data.accounts, (a) => a.id === id)
  for (const c of data.credit_cards) if (c.payment_account_id === id) c.payment_account_id = null
  for (const row of [...data.recurring_bills, ...data.recurring_incomes, ...data.debts, ...data.goals]) {
    if (row.account_id === id) row.account_id = null
  }
}

/** Informa o saldo correto numa data; a diferença vira um lançamento de "ajuste". */
export function adjustBalance(data: VaultData, id: string, input: unknown) {
  find(data.accounts, id, 'Conta não encontrada.')
  const { target_balance_cents, occurred_on } = parse(v.balanceAdjustmentSchema, input)
  const diff = target_balance_cents - (balancesAsOf(data, occurred_on).get(id) ?? 0)
  if (diff !== 0) {
    pushTransaction(data, {
      type: diff > 0 ? 'income' : 'expense', amount_cents: Math.abs(diff), description: 'Ajuste de saldo',
      category: 'ajuste', occurred_on, account_id: id,
    })
  }
  return { adjusted: diff !== 0, diff_cents: diff }
}

export function createCard(data: VaultData, input: unknown): CardRow {
  const value = parse(v.cardCreateSchema, input)
  if (value.payment_account_id) find(data.accounts, value.payment_account_id, 'Conta não encontrada.')
  const row: CardRow = { ...value, id: newId(), payment_account_id: value.payment_account_id ?? null, archived: false, created_at: now() }
  data.credit_cards.push(row)
  return row
}

export function updateCard(data: VaultData, id: string, input: unknown): CardRow {
  const row = find(data.credit_cards, id, 'Cartão não encontrado.')
  const value = parse(v.cardUpdateSchema, input)
  if (value.payment_account_id) find(data.accounts, value.payment_account_id, 'Conta não encontrada.')
  return Object.assign(row, value, {
    payment_account_id: value.payment_account_id === undefined ? row.payment_account_id : value.payment_account_id,
  })
}

export function deleteCard(data: VaultData, id: string) {
  find(data.credit_cards, id, 'Cartão não encontrado.')
  if (data.transactions.some((t) => t.card_id === id)) {
    throw new AppError('in_use', 'Este cartão tem compras. Arquive o cartão em vez de excluir.')
  }
  removeWhere(data.credit_cards, (c) => c.id === id)
}

/** Pagar mais do que falta sumiria com o dinheiro: a sobra não vai para outra fatura. `except` é o pagamento sendo editado. */
function checkInvoicePayment(data: VaultData, cardId: string, month: MonthKey, amount: number, except?: TransactionRow) {
  const totals = invoiceTotals(data).get(cardId)?.get(month)
  const same = except?.type === 'transfer' && except.card_id === cardId && except.invoice_month === month
  const remaining = (totals ? remainingOf(totals) : 0) + (same ? except.amount_cents : 0)
  if (amount <= remaining) return
  throw remaining === 0
    ? new AppError('conflict', totals ? 'Esta fatura já está paga.' : 'Esta fatura não tem nada para pagar.')
    : new AppError('validation', 'O valor é maior do que falta pagar nesta fatura. Se faltou registrar uma compra, registre antes.', {
        amount_cents: 'Maior do que falta pagar nesta fatura',
      })
}

export function payInvoice(data: VaultData, cardId: string, input: unknown): TransactionRow {
  find(data.credit_cards, cardId, 'Cartão não encontrado.')
  const value = parse(v.invoicePaymentSchema, input)
  find(data.accounts, value.account_id, 'Conta não encontrada.')
  checkInvoicePayment(data, cardId, value.invoice_month, value.amount_cents)
  return pushTransaction(data, {
    type: 'transfer', amount_cents: value.amount_cents, category: 'fatura', occurred_on: value.paid_on,
    description: `Pagamento da fatura de ${monthLabel(value.invoice_month, 'long')}`,
    account_id: value.account_id, card_id: cardId, invoice_month: value.invoice_month, payment_method: 'transferencia',
  })
}

// Lançamentos ----------------------------------------------------------------------------
type NewTransaction = Pick<TransactionRow, 'type' | 'amount_cents' | 'description' | 'category' | 'occurred_on'> & Partial<TransactionRow>

export function pushTransaction(data: VaultData, input: NewTransaction): TransactionRow {
  const row: TransactionRow = {
    account_id: null, card_id: null, transfer_account_id: null, invoice_month: null, bill_occurrence_id: null,
    income_occurrence_id: null, payment_method: null, installment_group: null, installment_number: null,
    installment_total: null, debt_id: null, debt_month: null, debt_interest_cents: null, import_key: null,
    ...input, id: input.id ?? newId(), created_at: input.created_at ?? now(),
  }
  data.transactions.push(row)
  return row
}

/** Fatura de uma compra: sempre calculada pelo fechamento do cartão. */
function invoiceForPurchase(data: VaultData, cardId: string, on: ISODate, allowArchived = false): MonthKey {
  const card = data.credit_cards.find((c) => c.id === cardId)
  if (!card) throw new AppError('validation', 'Cartão não encontrado.', { card_id: 'Cartão não encontrado' })
  if (card.archived && !allowArchived) {
    throw new AppError('validation', 'Este cartão está arquivado.', { card_id: 'Cartão arquivado' })
  }
  return invoiceMonthFor(on, card)
}

function transactionFields(data: VaultData, raw: unknown, current?: TransactionRow): NewTransaction {
  const input = parse(v.transactionCreateSchema, raw)
  for (const accountId of [input.account_id, input.transfer_account_id]) {
    if (accountId && !data.accounts.some((a) => a.id === accountId)) {
      throw new AppError('validation', 'Conta não encontrada.', { account_id: 'Conta não encontrada' })
    }
  }
  const base = {
    type: input.type, amount_cents: input.amount_cents, occurred_on: input.occurred_on,
    account_id: input.account_id ?? null, card_id: input.card_id ?? null,
    transfer_account_id: null, invoice_month: null, payment_method: input.payment_method ?? null,
  }
  if (input.type === 'transfer') {
    const payment_method = base.payment_method ?? 'transferencia'
    if (input.card_id) {
      find(data.credit_cards, input.card_id, 'Cartão não encontrado.')
      if (input.invoice_month) checkInvoicePayment(data, input.card_id, input.invoice_month, input.amount_cents, current)
      return {
        ...base, payment_method, invoice_month: input.invoice_month ?? null, category: 'fatura',
        description: input.description || 'Pagamento de fatura',
      }
    }
    return {
      ...base, payment_method, transfer_account_id: input.transfer_account_id ?? null, category: 'transferência',
      description: input.description || 'Transferência entre contas',
    }
  }
  const category = input.category ?? 'outros'
  if (input.card_id) {
    return {
      ...base, category, description: input.description, payment_method: 'credito',
      invoice_month: invoiceForPurchase(data, input.card_id, input.occurred_on, current?.card_id === input.card_id),
    }
  }
  return { ...base, category, description: input.description }
}

export function createTransaction(data: VaultData, input: unknown): TransactionRow {
  return pushTransaction(data, transactionFields(data, input))
}

export function updateTransaction(data: VaultData, id: string, input: unknown): TransactionRow {
  const row = find(data.transactions, id, 'Lançamento não encontrado.')
  if (row.debt_id) {
    throw new AppError('conflict', 'Este é o pagamento de uma dívida. Desfaça o pagamento em Planos para corrigir.')
  }
  const next = transactionFields(data, input, row)
  if (row.installment_group) {
    // Uma parcela continua na fatura dela, mesmo com a data mudada.
    if (next.card_id !== row.card_id || next.type !== 'expense') {
      throw new AppError('conflict', 'Para mudar o cartão de uma compra parcelada, apague as parcelas e lance de novo.')
    }
    next.invoice_month = row.invoice_month
  }
  if ((row.bill_occurrence_id && next.type !== 'expense') || (row.income_occurrence_id && next.type !== 'income')) {
    throw new AppError('conflict', 'Este lançamento está ligado a uma conta ou renda fixa. O tipo não pode mudar.')
  }
  Object.assign(row, next)
  const bill = data.bill_occurrences.find((o) => o.id === row.bill_occurrence_id)
  if (bill) bill.amount_cents = row.amount_cents
  const income = data.income_occurrences.find((o) => o.id === row.income_occurrence_id)
  if (income) income.amount_cents = row.amount_cents
  return row
}

/** Volta para "pendente" com o valor do cadastro: o valor trocado no pagamento valia só para aquele pagamento. */
function reopenBill(data: VaultData, o: BillOccurrenceRow) {
  const amount_cents = data.recurring_bills.find((b) => b.id === o.recurring_bill_id)?.amount_cents ?? o.amount_cents
  Object.assign(o, { status: 'pending', paid_transaction_id: null, amount_cents })
}
function reopenIncome(data: VaultData, o: IncomeOccurrenceRow) {
  const amount_cents = data.recurring_incomes.find((i) => i.id === o.recurring_income_id)?.amount_cents ?? o.amount_cents
  Object.assign(o, { status: 'pending', received_transaction_id: null, amount_cents })
}

/** Apaga um lançamento e devolve o que estava ligado a ele para "pendente". */
export function deleteTransaction(data: VaultData, id: string) {
  const row = find(data.transactions, id, 'Lançamento não encontrado.')
  for (const o of data.bill_occurrences) {
    if (o.paid_transaction_id === id || (o.id === row.bill_occurrence_id && o.status === 'paid')) reopenBill(data, o)
  }
  for (const o of data.income_occurrences) {
    if (o.received_transaction_id === id || (o.id === row.income_occurrence_id && o.status === 'received')) reopenIncome(data, o)
  }
  const debt = data.debts.find((d) => d.id === row.debt_id)
  // Desfaz exatamente o que o pagamento fez: devolve a parte que abateu a dívida.
  if (debt) debt.balance_cents = Math.max(0, debt.balance_cents + row.amount_cents - (row.debt_interest_cents ?? 0))
  removeWhere(data.transactions, (t) => t.id === id)
}

export function listTransactions(data: VaultData, raw: unknown): TransactionPage {
  const q = parse(v.transactionListQuerySchema, raw)
  const from = monthStart(q.mes)
  const to = monthEnd(q.mes)
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const needle = q.q ? fold(q.q) : ''
  const matches = data.transactions.filter((t) =>
    (q.fatura && q.card_id ? t.invoice_month === q.fatura : t.occurred_on >= from && t.occurred_on <= to) &&
    (!q.type || t.type === q.type) &&
    (!q.category || t.category === q.category) &&
    (!q.account_id || t.account_id === q.account_id || t.transfer_account_id === q.account_id) &&
    (!q.card_id || t.card_id === q.card_id) &&
    (!needle || fold(t.description).includes(needle)))
  matches.sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at))
  const start = (q.page - 1) * PAGE_SIZE
  return { items: matches.slice(start, start + PAGE_SIZE) as Transaction[], page: q.page, pageSize: PAGE_SIZE, total: matches.length }
}

// Compras parceladas -----------------------------------------------------------------------
/** Divide em parcelas inteiras; os centavos que sobram vão para as primeiras. */
export function splitInstallments(totalCents: number, count: number): number[] {
  const base = Math.floor(totalCents / count)
  const extra = totalCents - base * count
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0))
}

/**
 * Compra parcelada no cartão. `first_number` > 1 cadastra uma compra que já está
 * em andamento: só as parcelas que faltam são criadas.
 */
export function createInstallments(data: VaultData, raw: unknown): TransactionRow[] {
  const input = parse(v.installmentCreateSchema, raw)
  const first = invoiceForPurchase(data, input.card_id, input.occurred_on)
  const amounts = splitInstallments(input.total_cents, input.installments)
  if (amounts[amounts.length - 1] < 1) {
    throw new AppError('validation', 'O valor é baixo demais para tantas parcelas.', { total_cents: 'Valor baixo para tantas parcelas' })
  }
  const group = newId()
  const created_at = now()
  const month = monthKey(input.occurred_on)
  const rows: TransactionRow[] = []
  for (let n = input.first_number; n <= input.installments; n++) {
    const offset = n - input.first_number
    rows.push(pushTransaction(data, {
      type: 'expense', amount_cents: amounts[n - 1], description: input.description, category: input.category,
      occurred_on: dateInMonth(addMonths(month, offset), dayOfMonth(input.occurred_on)),
      card_id: input.card_id, invoice_month: addMonths(first, offset), payment_method: 'credito', created_at,
      installment_group: group, installment_number: n, installment_total: input.installments,
    }))
  }
  return rows
}

const groupRows = (data: VaultData, group: string) => {
  const rows = data.transactions.filter((t) => t.installment_group === group)
  if (rows.length === 0) throw new AppError('not_found', 'Compra parcelada não encontrada.')
  return rows.sort((a, b) => (a.installment_number ?? 0) - (b.installment_number ?? 0))
}

/** Muda descrição e categoria de todas as parcelas de uma vez. */
export function updateInstallments(data: VaultData, group: string, raw: unknown) {
  const value = parse(v.installmentUpdateSchema, raw)
  for (const row of groupRows(data, group)) Object.assign(row, value)
}

/** Apaga todas as parcelas, ou só as que ainda não venceram (quitação antecipada). */
export function deleteInstallments(data: VaultData, group: string, scope: 'all' | 'future', today: ISODate = todayLocal()) {
  const rows = groupRows(data, group)
  const card = data.credit_cards.find((c) => c.id === rows[0].card_id)
  const openInvoice = card ? invoiceMonthFor(today, card) : currentMonthKey()
  const doomed = new Set(rows.filter((r) => scope === 'all' || (r.invoice_month ?? '') > openInvoice).map((r) => r.id))
  if (doomed.size === 0) throw new AppError('conflict', 'Não há parcelas futuras para apagar.')
  removeWhere(data.transactions, (t) => doomed.has(t.id))
  return doomed.size
}

// Contas fixas e rendas fixas ----------------------------------------------------------------
/** Falta gerar alguma ocorrência deste mês? Evita gravar à toa só por abrir a tela. */
export function missingOccurrences(data: VaultData, month: MonthKey) {
  const haveBills = new Set(data.bill_occurrences.filter((o) => o.month === month).map((o) => o.recurring_bill_id))
  const haveIncomes = new Set(data.income_occurrences.filter((o) => o.month === month).map((o) => o.recurring_income_id))
  return {
    bills: billOccurrencesForMonth(data.recurring_bills, month).filter((o) => !haveBills.has(o.recurring_bill_id)),
    incomes: incomeOccurrencesForMonth(data.recurring_incomes, month).filter((o) => !haveIncomes.has(o.recurring_income_id)),
  }
}

type Missing = ReturnType<typeof missingOccurrences>

function addOccurrences(data: VaultData, missing: Missing): boolean {
  for (const o of missing.bills) data.bill_occurrences.push({ ...o, id: newId(), status: 'pending', paid_transaction_id: null })
  for (const o of missing.incomes) data.income_occurrences.push({ ...o, id: newId(), status: 'pending', received_transaction_id: null })
  return missing.bills.length + missing.incomes.length > 0
}

/** Virada de mês. Pode rodar várias vezes: nunca duplica. */
export const ensureMonth = (data: VaultData, month: MonthKey): boolean => addOccurrences(data, missingOccurrences(data, month))

/** Depois de tanto tempo sem abrir o app, contas mais antigas que isso só atrapalham. */
export const CATCH_UP_MONTHS = 24

/**
 * O que falta gerar até o mês atual, para os meses em que o app não foi aberto.
 * Cada conta segue do último mês que ela já tem (ou do começo dela). Um mês futuro
 * que a pessoa só olhou não conta como último.
 */
export function missingUntil(data: VaultData, current: MonthKey): Missing {
  const last = new Map<string, MonthKey>()
  const see = (id: string, month: MonthKey) => { if (month <= current && month > (last.get(id) ?? '')) last.set(id, month) }
  for (const o of data.bill_occurrences) see(o.recurring_bill_id, o.month)
  for (const o of data.income_occurrences) see(o.recurring_income_id, o.month)
  const months = Array.from({ length: CATCH_UP_MONTHS }, (_, i) => missingOccurrences(data, addMonths(current, i + 1 - CATCH_UP_MONTHS)))
  return {
    bills: months.flatMap((m) => m.bills).filter((o) => o.month > (last.get(o.recurring_bill_id) ?? '')),
    incomes: months.flatMap((m) => m.incomes).filter((o) => o.month > (last.get(o.recurring_income_id) ?? '')),
  }
}

/** Gera todos os meses até o atual de uma vez. Pode rodar várias vezes: nunca duplica. */
export const ensureUntil = (data: VaultData, current: MonthKey): boolean => addOccurrences(data, missingUntil(data, current))

const sortRecurring = <T extends { active: boolean; name: string }>(rows: T[], day: (r: T) => number) =>
  [...rows].sort((a, b) => Number(b.active) - Number(a.active) || day(a) - day(b) || a.name.localeCompare(b.name))

export const listRecurringBills = (data: VaultData) => sortRecurring(data.recurring_bills, (b) => b.due_day)
export const listRecurringIncomes = (data: VaultData) => sortRecurring(data.recurring_incomes, (i) => i.day)

export function createBill(data: VaultData, input: unknown) {
  const value = parse(v.recurringBillCreateSchema, input)
  const row = {
    ...value, id: newId(), category: value.category as VaultData['recurring_bills'][number]['category'],
    account_id: value.account_id ?? null, end_month: value.end_month ?? null, active: true, created_at: now(),
  }
  data.recurring_bills.push(row)
  return row
}

export function createIncome(data: VaultData, input: unknown) {
  const value = parse(v.recurringIncomeCreateSchema, input)
  const row = {
    ...value, id: newId(), category: 'receita' as const, account_id: value.account_id ?? null,
    end_month: value.end_month ?? null, active: true, created_at: now(),
  }
  data.recurring_incomes.push(row)
  return row
}

/** O dia já chegou neste mês? Então é preciso perguntar se o deste mês já foi pago ou já caiu. */
export const dayHasCome = (day: number, today: ISODate): boolean =>
  Number.isInteger(day) && day >= 1 && day <= 31 && dateInMonth(monthKey(today), day) <= today

/**
 * Primeiro mês de uma conta ou renda fixa nova. O que aconteceu antes de hoje já está
 * no saldo, então nunca começa no passado; e, se o deste mês já foi resolvido, começa no próximo.
 */
export function firstMonthOf(viewed: MonthKey, day: number, alreadyDone: boolean, today: ISODate): MonthKey {
  const current = monthKey(today)
  if (viewed > current) return viewed
  return alreadyDone && dayHasCome(day, today) ? addMonths(current, 1) : current
}

/** O que já foi pago guarda o valor da época; só o que está pendente muda. */
function syncPending(
  rows: Array<{ month: MonthKey; status: string; amount_cents: number }>,
  setDay: (row: never, date: ISODate) => void,
  from: MonthKey,
  change: { amount_cents?: number; day?: number; end_month?: MonthKey | null; active?: boolean },
  belongs: (row: never) => boolean,
) {
  removeWhere(rows, (r) =>
    belongs(r as never) && r.status === 'pending' &&
    ((!!change.end_month && r.month > change.end_month) || (change.active === false && r.month > from)))
  for (const r of rows) {
    if (!belongs(r as never) || r.status !== 'pending' || r.month < from) continue
    if (change.amount_cents !== undefined) r.amount_cents = change.amount_cents
    if (change.day !== undefined) setDay(r as never, dateInMonth(r.month, change.day))
  }
}

export function updateBill(data: VaultData, id: string, input: unknown, from: MonthKey = currentMonthKey()) {
  const row = find(data.recurring_bills, id, 'Conta fixa não encontrada.')
  const value = parse(v.recurringBillUpdateSchema, input)
  Object.assign(row, value)
  syncPending(data.bill_occurrences, (o: { due_on: ISODate }, date) => { o.due_on = date }, from,
    { ...value, day: value.due_day }, (o: { recurring_bill_id: string }) => o.recurring_bill_id === id)
  return row
}

export function updateIncome(data: VaultData, id: string, input: unknown, from: MonthKey = currentMonthKey()) {
  const row = find(data.recurring_incomes, id, 'Renda fixa não encontrada.')
  const value = parse(v.recurringIncomeUpdateSchema, input)
  Object.assign(row, value)
  syncPending(data.income_occurrences, (o: { expected_on: ISODate }, date) => { o.expected_on = date }, from,
    value, (o: { recurring_income_id: string }) => o.recurring_income_id === id)
  return row
}

/** A partir de que mês some uma conta ou renda encerrada em `month`: o que já foi pago ou recebido nele fica. */
export function endsFrom(data: VaultData, id: string, month: MonthKey): MonthKey {
  const settled = data.bill_occurrences.some((o) => o.recurring_bill_id === id && o.month === month && o.status === 'paid') ||
    data.income_occurrences.some((o) => o.recurring_income_id === id && o.month === month && o.status === 'received')
  return settled ? addMonths(month, 1) : month
}

/** Encerra uma conta ou renda fixa. Devolve o primeiro mês em que ela não aparece mais. */
export function endRecurring(data: VaultData, id: string, month: MonthKey): MonthKey {
  const row = [...data.recurring_bills, ...data.recurring_incomes].find((r) => r.id === id)
  if (!row) throw new AppError('not_found', 'Conta fixa não encontrada.')
  const from = endsFrom(data, id, month)
  row.end_month = addMonths(from, -1)
  removeWhere(data.bill_occurrences, (o) => o.recurring_bill_id === id && o.month >= from && o.status !== 'paid')
  removeWhere(data.income_occurrences, (o) => o.recurring_income_id === id && o.month >= from && o.status !== 'received')
  // Encerrada antes de valer: sem nenhum mês, o cadastro ficaria escondido para sempre.
  const used = data.bill_occurrences.some((o) => o.recurring_bill_id === id) || data.income_occurrences.some((o) => o.recurring_income_id === id)
  if (!used && row.end_month < row.start_month) {
    removeWhere(data.recurring_bills, (b) => b.id === id)
    removeWhere(data.recurring_incomes, (i) => i.id === id)
  }
  return from
}

/** Apaga o cadastro e as ocorrências; os lançamentos já feitos continuam no histórico. */
export function deleteBill(data: VaultData, id: string) {
  find(data.recurring_bills, id, 'Conta fixa não encontrada.')
  const gone = new Set(data.bill_occurrences.filter((o) => o.recurring_bill_id === id).map((o) => o.id))
  for (const t of data.transactions) if (t.bill_occurrence_id && gone.has(t.bill_occurrence_id)) t.bill_occurrence_id = null
  removeWhere(data.bill_occurrences, (o) => gone.has(o.id))
  removeWhere(data.recurring_bills, (b) => b.id === id)
}

export function deleteIncome(data: VaultData, id: string) {
  find(data.recurring_incomes, id, 'Renda fixa não encontrada.')
  const gone = new Set(data.income_occurrences.filter((o) => o.recurring_income_id === id).map((o) => o.id))
  for (const t of data.transactions) if (t.income_occurrence_id && gone.has(t.income_occurrence_id)) t.income_occurrence_id = null
  removeWhere(data.income_occurrences, (o) => gone.has(o.id))
  removeWhere(data.recurring_incomes, (i) => i.id === id)
}

export type BillAction = 'pay' | 'unpay' | 'skip' | 'unskip'
export function billAction(data: VaultData, id: string, action: BillAction, body?: unknown) {
  const occurrence = find(data.bill_occurrences, id, 'Conta do mês não encontrada.')
  if (action === 'skip' || action === 'unskip') {
    const [from, to] = action === 'skip' ? (['pending', 'skipped'] as const) : (['skipped', 'pending'] as const)
    if (occurrence.status !== from) throw new AppError('conflict', 'A situação desta conta já mudou.')
    occurrence.status = to
    return
  }
  if (action === 'unpay') {
    if (occurrence.paid_transaction_id && data.transactions.some((t) => t.id === occurrence.paid_transaction_id)) {
      deleteTransaction(data, occurrence.paid_transaction_id)
    }
    reopenBill(data, occurrence)
    return
  }
  if (occurrence.status === 'paid') throw new AppError('conflict', 'Esta conta já está paga.')
  const input = parse(v.payBillSchema, body)
  const bill = find(data.recurring_bills, occurrence.recurring_bill_id)
  if (input.account_id) find(data.accounts, input.account_id, 'Conta não encontrada.')
  const amount_cents = input.amount_cents ?? occurrence.amount_cents
  const tx = pushTransaction(data, {
    type: 'expense', amount_cents, description: bill.name, category: bill.category, occurred_on: input.paid_on,
    account_id: input.account_id ?? null, card_id: input.card_id ?? null,
    invoice_month: input.card_id ? invoiceForPurchase(data, input.card_id, input.paid_on) : null,
    payment_method: input.card_id ? 'credito' : (input.payment_method ?? null), bill_occurrence_id: occurrence.id,
  })
  Object.assign(occurrence, { status: 'paid', paid_transaction_id: tx.id, amount_cents })
}

export type IncomeAction = 'receive' | 'unreceive' | 'skip' | 'unskip'
export function incomeAction(data: VaultData, id: string, action: IncomeAction, body?: unknown) {
  const occurrence = find(data.income_occurrences, id, 'Renda do mês não encontrada.')
  if (action === 'skip' || action === 'unskip') {
    const [from, to] = action === 'skip' ? (['pending', 'skipped'] as const) : (['skipped', 'pending'] as const)
    if (occurrence.status !== from) throw new AppError('conflict', 'A situação desta renda já mudou.')
    occurrence.status = to
    return
  }
  if (action === 'unreceive') {
    if (occurrence.received_transaction_id && data.transactions.some((t) => t.id === occurrence.received_transaction_id)) {
      deleteTransaction(data, occurrence.received_transaction_id)
    }
    reopenIncome(data, occurrence)
    return
  }
  if (occurrence.status === 'received') throw new AppError('conflict', 'Esta renda já foi recebida.')
  const input = parse(v.receiveIncomeSchema, body)
  const income = find(data.recurring_incomes, occurrence.recurring_income_id)
  find(data.accounts, input.account_id, 'Conta não encontrada.')
  const amount_cents = input.amount_cents ?? occurrence.amount_cents
  const tx = pushTransaction(data, {
    type: 'income', amount_cents, description: income.name, category: income.category, occurred_on: input.received_on,
    account_id: input.account_id, income_occurrence_id: occurrence.id,
  })
  Object.assign(occurrence, { status: 'received', received_transaction_id: tx.id, amount_cents })
}

// Resumo do mês e gráficos ---------------------------------------------------------------------
const total = (map: Map<string, number>) => [...map.values()].reduce((a, b) => a + b, 0)

export function monthOverview(data: VaultData, month: MonthKey, today: ISODate = todayLocal()) {
  const from = monthStart(month)
  const to = monthEnd(month)
  const cash = { income_cents: 0, expense_cents: 0, card_payments_cents: 0, adjustments_cents: 0, card_spending_cents: 0 }
  for (const t of data.transactions) {
    if (t.occurred_on < from || t.occurred_on > to) continue
    if (t.type === 'transfer') {
      if (t.card_id) cash.card_payments_cents += t.amount_cents
    } else if (t.account_id && t.category === 'ajuste') {
      cash.adjustments_cents += t.type === 'income' ? t.amount_cents : -t.amount_cents
    } else if (t.account_id) {
      cash[t.type === 'income' ? 'income_cents' : 'expense_cents'] += t.amount_cents
    } else {
      cash.card_spending_cents += t.type === 'expense' ? t.amount_cents : -t.amount_cents
    }
  }
  const bills = new Map(data.recurring_bills.map((b) => [b.id, b]))
  const incomes = new Map(data.recurring_incomes.map((i) => [i.id, i]))
  const billView = (o: VaultData['bill_occurrences'][number]): BillOccurrence => {
    const b = bills.get(o.recurring_bill_id)
    return { ...o, bill: { name: b?.name ?? 'Conta', category: b?.category ?? 'outros', account_id: b?.account_id ?? null, due_day: b?.due_day ?? 1 } }
  }
  const incomeView = (o: VaultData['income_occurrences'][number]): IncomeOccurrence => {
    const i = incomes.get(o.recurring_income_id)
    return { ...o, income: { name: i?.name ?? 'Renda', account_id: i?.account_id ?? null } }
  }
  const byDue = (a: BillOccurrence, b: BillOccurrence) => a.due_on.localeCompare(b.due_on)
  const monthBills = data.bill_occurrences.filter((o) => o.month === month).map(billView).sort(byDue)
  const monthIncomes = data.income_occurrences.filter((o) => o.month === month).map(incomeView)
    .sort((a, b) => a.expected_on.localeCompare(b.expected_on))
  const pendingSum = (rows: Array<{ status: string; amount_cents: number }>) =>
    rows.filter((r) => r.status === 'pending').reduce((a, r) => a + r.amount_cents, 0)
  return {
    month,
    today,
    summary: {
      opening_balance_cents: total(balancesAsOf(data, monthEnd(addMonths(month, -1)))),
      closing_balance_cents: total(balancesAsOf(data, to)),
      ...cash,
      bills_pending_cents: pendingSum(monthBills),
      incomes_pending_cents: pendingSum(monthIncomes),
    },
    bills: monthBills,
    incomes: monthIncomes,
    overdue: data.bill_occurrences.filter((o) => o.status === 'pending' && o.due_on < today).map(billView).sort(byDue),
  }
}
export type MonthOverview = ReturnType<typeof monthOverview>

const isSpending = (t: TransactionRow) => t.type === 'expense' && t.category !== 'ajuste'

export function analytics(data: VaultData, month: MonthKey) {
  const first = addMonths(month, -5)
  const trend = Array.from({ length: 6 }, (_, i) => ({ month: addMonths(first, i), income_cents: 0, expense_cents: 0 }))
  const byTrendMonth = new Map(trend.map((t) => [t.month, t]))
  const categories = new Map<string, number>()
  const days = new Map<string, number>()
  const methods = new Map<string, number>()
  const add = (map: Map<string, number>, key: string, cents: number) => map.set(key, (map.get(key) ?? 0) + cents)
  for (const t of data.transactions) {
    const m = monthKey(t.occurred_on)
    const slot = byTrendMonth.get(m)
    if (!slot) continue
    if (t.type === 'income' && t.account_id && t.category !== 'ajuste') slot.income_cents += t.amount_cents
    if (!isSpending(t)) continue
    slot.expense_cents += t.amount_cents
    if (m !== month) continue
    add(categories, t.category, t.amount_cents)
    add(days, t.occurred_on, t.amount_cents)
    add(methods, t.card_id ? 'credito' : (t.payment_method ?? 'outros'), t.amount_cents)
  }
  const toList = (map: Map<string, number>) => [...map].map(([key, cents]) => ({ key, cents }))
  return {
    month,
    trend,
    byCategory: toList(categories).sort((a, b) => b.cents - a.cents),
    byDay: toList(days).sort((a, b) => a.key.localeCompare(b.key)),
    byPaymentMethod: toList(methods).sort((a, b) => b.cents - a.cents),
  }
}
export type Analytics = ReturnType<typeof analytics>

export function setDisplayName(data: VaultData, input: unknown) {
  data.display_name = parse(v.profileUpdateSchema, input).display_name || null
}
