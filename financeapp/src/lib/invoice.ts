/**
 * Faturas de cartão de crédito.
 *
 * Uma fatura é identificada pelo MÊS DE VENCIMENTO ("fatura de novembro" vence em
 * novembro). A compra feita até o dia do fechamento (inclusive) entra na fatura que
 * fecha naquele mês; compra depois do fechamento vai para a fatura seguinte.
 * Se o vencimento é num dia anterior ou igual ao fechamento (ex.: fecha 28, vence 5),
 * a fatura vence no mês seguinte ao fechamento.
 */
import { addDays, addMonths, dateInMonth, monthKey, type ISODate, type MonthKey } from './dates'

export interface CardCycle {
  closing_day: number
  due_day: number
}

/** O vencimento cai no mês seguinte ao fechamento? */
function dueInNextMonth(card: CardCycle): boolean {
  return card.due_day <= card.closing_day
}

/** Mês em que fecha a fatura que recebe uma compra feita em `purchase`. */
export function closingMonthFor(purchase: ISODate, closingDay: number): MonthKey {
  const month = monthKey(purchase)
  return purchase <= dateInMonth(month, closingDay) ? month : addMonths(month, 1)
}

/** Fatura (mês de vencimento) em que entra uma compra feita em `purchase`. */
export function invoiceMonthFor(purchase: ISODate, card: CardCycle): MonthKey {
  const closing = closingMonthFor(purchase, card.closing_day)
  return dueInNextMonth(card) ? addMonths(closing, 1) : closing
}

/** Datas de fechamento e vencimento de uma fatura (dia 31 vira o último dia do mês). */
export function invoiceDates(invoiceMonth: MonthKey, card: CardCycle): { closingOn: ISODate; dueOn: ISODate } {
  const closingMonth = dueInNextMonth(card) ? addMonths(invoiceMonth, -1) : invoiceMonth
  return {
    closingOn: dateInMonth(closingMonth, card.closing_day),
    dueOn: dateInMonth(invoiceMonth, card.due_day),
  }
}

/** Período de compras da fatura: do dia seguinte ao fechamento anterior até o fechamento. */
export function invoicePeriod(invoiceMonth: MonthKey, card: CardCycle): { from: ISODate; to: ISODate } {
  const { closingOn } = invoiceDates(invoiceMonth, card)
  const previous = invoiceDates(addMonths(invoiceMonth, -1), card).closingOn
  return { from: addDays(previous, 1), to: closingOn }
}

export type InvoiceStatus = 'aberta' | 'fechada' | 'paga' | 'vencida'

export interface InvoiceTotals {
  charges_cents: number
  credits_cents: number
  payments_cents: number
}

export interface InvoiceSummary extends InvoiceTotals {
  invoice_month: MonthKey
  closing_on: ISODate
  due_on: ISODate
  total_cents: number
  remaining_cents: number
  status: InvoiceStatus
}

/** Quanto falta pagar. Nunca é negativo: estorno maior que a fatura não vira dívida. */
export const remainingOf = (t: InvoiceTotals): number => Math.max(0, t.charges_cents - t.credits_cents - t.payments_cents)

/** Tinha o que pagar e já foi tudo pago, mesmo que a fatura ainda esteja aberta para compras novas. */
export const isPaidOff = (i: Pick<InvoiceSummary, 'payments_cents' | 'remaining_cents'>): boolean => i.payments_cents > 0 && i.remaining_cents === 0

export function summarizeInvoice(
  invoiceMonth: MonthKey,
  card: CardCycle,
  totals: InvoiceTotals,
  today: ISODate,
): InvoiceSummary {
  const { closingOn, dueOn } = invoiceDates(invoiceMonth, card)
  const remaining = remainingOf(totals)
  let status: InvoiceStatus
  if (today <= closingOn) status = 'aberta'
  else if (remaining === 0) status = 'paga'
  else if (today > dueOn) status = 'vencida'
  else status = 'fechada'
  return {
    invoice_month: invoiceMonth,
    closing_on: closingOn,
    due_on: dueOn,
    ...totals,
    total_cents: totals.charges_cents - totals.credits_cents,
    remaining_cents: remaining,
    status,
  }
}

/**
 * Limite disponível = limite - saldo devedor (compras - estornos - pagamentos de
 * todas as faturas). Excluir uma compra reduz o saldo devedor e libera o limite.
 */
export function availableLimit(limitCents: number, invoices: InvoiceTotals[]): number {
  const outstanding = invoices.reduce(
    (acc, i) => acc + i.charges_cents - i.credits_cents - i.payments_cents,
    0,
  )
  return limitCents - Math.max(0, outstanding)
}

/**
 * Lista de faturas para exibir: todas as que têm movimento mais a fatura aberta
 * (mesmo vazia), da mais recente para a mais antiga.
 */
export function buildInvoiceList(
  card: CardCycle,
  totalsByMonth: Map<MonthKey, InvoiceTotals>,
  today: ISODate,
): InvoiceSummary[] {
  const months = new Set(totalsByMonth.keys())
  months.add(invoiceMonthFor(today, card))
  const empty: InvoiceTotals = { charges_cents: 0, credits_cents: 0, payments_cents: 0 }
  return [...months]
    .sort((a, b) => (a < b ? 1 : -1))
    .map((m) => summarizeInvoice(m, card, totalsByMonth.get(m) ?? empty, today))
}
