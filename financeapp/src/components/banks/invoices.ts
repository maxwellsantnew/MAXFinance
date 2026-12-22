import { todayLocal } from '@/lib/dates'
import { invoiceMonthFor, type InvoiceSummary } from '@/lib/invoice'
import type { CardWithInvoices } from '@/lib/queries'

/** Faturas a pagar da mais antiga para a mais nova; as pagas, ao contrário. */
export function groupInvoices(card: CardWithInvoices): { unpaid: InvoiceSummary[]; paid: InvoiceSummary[] } {
  const sorted = [...card.invoices].sort((a, b) => a.invoice_month.localeCompare(b.invoice_month))
  return { unpaid: sorted.filter((i) => i.status !== 'paga'), paid: sorted.filter((i) => i.status === 'paga').reverse() }
}

/** A fatura que pede atenção: a mais antiga já fechada e sem pagar; senão, a aberta. */
export function invoiceToPay(card: CardWithInvoices): InvoiceSummary | null {
  return groupInvoices(card).unpaid.find((i) => i.status !== 'aberta') ?? card.open_invoice ?? card.invoices[0] ?? null
}

/** Estado em palavra. As faturas depois da atual também são "abertas" no motor, mas só existem pelas parcelas. */
export function invoiceState(invoice: InvoiceSummary, card: CardWithInvoices): string {
  return invoice.status === 'aberta' && invoice.invoice_month > invoiceMonthFor(todayLocal(), card) ? 'futura' : invoice.status
}
