/**
 * Regras de negócio usadas pelas rotas da API. Todas as consultas usam o cliente
 * do usuário (RLS ativo), nunca a service role.
 */
import type { ServerSupabase } from '@/lib/supabase/server'
import { HttpError, unwrap } from '@/lib/api/route'
import { addMonths, monthEnd, monthStart, type ISODate, type MonthKey } from '@/lib/dates'
import { availableLimit, buildInvoiceList, invoiceMonthFor, type InvoiceTotals } from '@/lib/invoice'
import { billOccurrencesForMonth, incomeOccurrencesForMonth } from '@/lib/recurrence'
import type { Account, BillOccurrence, CreditCard, IncomeOccurrence } from '@/lib/types'

export const ACCOUNT_COLUMNS = 'id, name, institution, type, opening_balance_cents, opening_date, archived'
export const CARD_COLUMNS = 'id, name, limit_cents, closing_day, due_day, payment_account_id, archived'
export const TRANSACTION_COLUMNS =
  'id, type, amount_cents, description, category, occurred_on, account_id, card_id, transfer_account_id, invoice_month, bill_occurrence_id, income_occurrence_id, payment_method, created_at'

/** Saldos de todas as contas do usuário ao fim do dia `asOf`. */
export async function balancesAsOf(supabase: ServerSupabase, asOf: ISODate): Promise<Map<string, number>> {
  const rows = unwrap(await supabase.rpc('account_balances', { p_as_of: asOf })) as Array<{
    account_id: string
    balance_cents: number
  }>
  return new Map(rows.map((r) => [r.account_id, Number(r.balance_cents)]))
}

export async function listAccounts(supabase: ServerSupabase, today: ISODate): Promise<Account[]> {
  const [accounts, balances] = await Promise.all([
    supabase.from('accounts').select(ACCOUNT_COLUMNS).order('archived').order('created_at'),
    balancesAsOf(supabase, today),
  ])
  return (unwrap(accounts) as Omit<Account, 'balance_cents'>[]).map((a) => ({
    ...a,
    opening_balance_cents: Number(a.opening_balance_cents),
    balance_cents: balances.get(a.id) ?? Number(a.opening_balance_cents),
  }))
}

export async function getCard(supabase: ServerSupabase, cardId: string): Promise<CreditCard> {
  const { data, error } = await supabase.from('credit_cards').select(CARD_COLUMNS).eq('id', cardId).maybeSingle()
  if (error) throw new HttpError(500, 'internal', 'Erro interno. Tente novamente.')
  if (!data) throw new HttpError(400, 'validation', 'Cartão não encontrado.', { card_id: 'Cartão não encontrado' })
  return { ...data, limit_cents: Number(data.limit_cents) } as CreditCard
}

/** Fatura em que uma compra no cartão entra (calculada no servidor, nunca vem do cliente). */
export async function invoiceMonthForPurchase(supabase: ServerSupabase, cardId: string, occurredOn: ISODate) {
  const card = await getCard(supabase, cardId)
  if (card.archived) throw new HttpError(400, 'validation', 'Este cartão está arquivado.', { card_id: 'Cartão arquivado' })
  return invoiceMonthFor(occurredOn, card)
}

export async function invoiceTotals(supabase: ServerSupabase, cardId?: string) {
  const rows = unwrap(await supabase.rpc('card_invoice_totals', { p_card_id: cardId ?? null })) as Array<
    InvoiceTotals & { card_id: string; invoice_month: MonthKey }
  >
  const byCard = new Map<string, Map<MonthKey, InvoiceTotals>>()
  for (const r of rows) {
    const months = byCard.get(r.card_id) ?? new Map()
    months.set(r.invoice_month, {
      charges_cents: Number(r.charges_cents),
      credits_cents: Number(r.credits_cents),
      payments_cents: Number(r.payments_cents),
    })
    byCard.set(r.card_id, months)
  }
  return byCard
}

export async function listCardsWithInvoices(supabase: ServerSupabase, today: ISODate) {
  const [cardsResult, totals] = await Promise.all([
    supabase.from('credit_cards').select(CARD_COLUMNS).order('archived').order('created_at'),
    invoiceTotals(supabase),
  ])
  const cards = unwrap(cardsResult) as CreditCard[]
  return cards.map((card) => {
    const months = totals.get(card.id) ?? new Map<MonthKey, InvoiceTotals>()
    const invoices = buildInvoiceList(card, months, today)
    const openMonth = invoiceMonthFor(today, card)
    return {
      ...card,
      limit_cents: Number(card.limit_cents),
      available_cents: availableLimit(Number(card.limit_cents), [...months.values()]),
      open_invoice: invoices.find((i) => i.invoice_month === openMonth) ?? null,
      invoices,
    }
  })
}

/**
 * Virada de mês: gera (se ainda não existirem) as ocorrências das contas fixas e
 * das rendas fixas do mês. Idempotente: INSERT ... ON CONFLICT DO NOTHING.
 */
export async function ensureMonthOccurrences(supabase: ServerSupabase, month: MonthKey) {
  const [bills, incomes] = await Promise.all([
    supabase
      .from('recurring_bills')
      .select('id, amount_cents, due_day, start_month, end_month, active')
      .eq('active', true)
      .lte('start_month', month)
      .or(`end_month.is.null,end_month.gte.${month}`),
    supabase
      .from('recurring_incomes')
      .select('id, amount_cents, day, start_month, end_month, active')
      .eq('active', true)
      .lte('start_month', month)
      .or(`end_month.is.null,end_month.gte.${month}`),
  ])
  const billRows = billOccurrencesForMonth(unwrap(bills), month)
  const incomeRows = incomeOccurrencesForMonth(unwrap(incomes), month)
  await Promise.all([
    billRows.length > 0
      ? supabase
          .from('bill_occurrences')
          .upsert(billRows, { onConflict: 'recurring_bill_id,month', ignoreDuplicates: true })
          .then(unwrap)
      : null,
    incomeRows.length > 0
      ? supabase
          .from('income_occurrences')
          .upsert(incomeRows, { onConflict: 'recurring_income_id,month', ignoreDuplicates: true })
          .then(unwrap)
      : null,
  ])
}

const BILL_OCCURRENCE_SELECT =
  'id, recurring_bill_id, month, due_on, amount_cents, status, paid_transaction_id, bill:recurring_bills(name, category, account_id, due_day)'
const INCOME_OCCURRENCE_SELECT =
  'id, recurring_income_id, month, expected_on, amount_cents, status, received_transaction_id, income:recurring_incomes(name, account_id)'

function sumBalances(map: Map<string, number>) {
  let total = 0
  for (const v of map.values()) total += v
  return total
}

/** Resumo de um mês: saldo inicial, entradas, saídas, saldo final, contas e rendas. */
export async function monthOverview(supabase: ServerSupabase, month: MonthKey, today: ISODate) {
  await ensureMonthOccurrences(supabase, month)
  const from = monthStart(month)
  const to = monthEnd(month)
  const previousEnd = monthEnd(addMonths(month, -1))

  const [opening, closing, cashflow, bills, incomes, overdue] = await Promise.all([
    balancesAsOf(supabase, previousEnd),
    balancesAsOf(supabase, to),
    supabase.rpc('cashflow_totals', { p_from: from, p_to: to }).single(),
    supabase.from('bill_occurrences').select(BILL_OCCURRENCE_SELECT).eq('month', month).order('due_on'),
    supabase.from('income_occurrences').select(INCOME_OCCURRENCE_SELECT).eq('month', month).order('expected_on'),
    // Atrasadas: qualquer mês, pendente e com vencimento (data completa) antes de hoje.
    supabase
      .from('bill_occurrences')
      .select(BILL_OCCURRENCE_SELECT)
      .eq('status', 'pending')
      .lt('due_on', today)
      .order('due_on'),
  ])

  const cf = unwrap(cashflow) as Record<string, number>
  const num = (v: unknown) => Number(v ?? 0)
  const billList = (unwrap(bills) as unknown as BillOccurrence[]).map((b) => ({ ...b, amount_cents: num(b.amount_cents) }))
  const incomeList = (unwrap(incomes) as unknown as IncomeOccurrence[]).map((i) => ({ ...i, amount_cents: num(i.amount_cents) }))

  return {
    month,
    today,
    summary: {
      opening_balance_cents: sumBalances(opening),
      closing_balance_cents: sumBalances(closing),
      income_cents: num(cf.income_cents),
      expense_cents: num(cf.expense_cents),
      card_payments_cents: num(cf.card_payments_cents),
      adjustments_cents: num(cf.adjustments_cents),
      card_spending_cents: num(cf.card_spending_cents),
      bills_pending_cents: billList.filter((b) => b.status === 'pending').reduce((a, b) => a + b.amount_cents, 0),
      incomes_pending_cents: incomeList.filter((i) => i.status === 'pending').reduce((a, i) => a + i.amount_cents, 0),
    },
    bills: billList,
    incomes: incomeList,
    overdue: (unwrap(overdue) as unknown as BillOccurrence[]).map((b) => ({ ...b, amount_cents: num(b.amount_cents) })),
  }
}

export type MonthOverview = Awaited<ReturnType<typeof monthOverview>>
export type CardWithInvoices = Awaited<ReturnType<typeof listCardsWithInvoices>>[number]
