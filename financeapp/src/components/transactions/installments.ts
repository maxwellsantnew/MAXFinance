/** Contas da compra parcelada no formulário. A divisão final é do motor (ledger). */
import { splitInstallments } from '@/lib/engine/ledger'
import { invoiceMonthFor, invoicePeriod, type CardCycle } from '@/lib/invoice'
import { todayLocal, type ISODate, type MonthKey } from '@/lib/dates'
import { MAX_INSTALLMENTS } from '@/lib/validation'

export interface InstallmentChoice {
  /** Texto do campo: "1" é à vista. */
  count: string
  /** Digitando um número que não está na lista. */
  custom: boolean
  /** O valor digitado é o total da compra ou o de cada parcela? */
  per: 'total' | 'each'
  /** Compra que já começou: só as parcelas que faltam entram. */
  ongoing: boolean
  next: number
  /** Fatura em que cai a próxima parcela de uma compra em andamento. */
  invoice: MonthKey | ''
}

export const SINGLE: InstallmentChoice = { count: '1', custom: false, per: 'total', ongoing: false, next: 2, invoice: '' }
export const LIST_MAX = 48

/** Quantidade de parcelas, ou `null` se o que foi digitado não serve. */
export function countOf(choice: InstallmentChoice): number | null {
  const n = /^\d{1,2}$/.test(choice.count) ? Number(choice.count) : 0
  return n >= (choice.custom ? 2 : 1) && n <= MAX_INSTALLMENTS ? n : null
}

export const totalOf = (choice: InstallmentChoice, cents: number, count: number) => (choice.per === 'each' ? cents * count : cents)

/** "10x de R$ 28,99" ou "9x de R$ 29,00 e 1x de R$ 28,99" quando a divisão não é exata. */
export function describeSplit(totalCents: number, count: number, money: (cents: number) => string): string {
  const amounts = splitInstallments(totalCents, count)
  const last = amounts[count - 1]
  const bigger = amounts.filter((a) => a !== last).length
  return bigger === 0 ? `${count}x de ${money(last)}` : `${bigger}x de ${money(amounts[0])} e ${count - bigger}x de ${money(last)}`
}

/** Valor de cada parcela em poucas palavras. Quando não divide exato, diz "cerca de": 3 de R$ 33,34 seriam R$ 100,02. */
export function aboutEach(totalCents: number, count: number, money: (cents: number) => string): string {
  const each = money(Math.round(totalCents / count))
  return totalCents % count === 0 ? each : `cerca de ${each}`
}

/** Um dia que cai na fatura escolhida. */
export function dayInInvoice(card: CardCycle, invoice: MonthKey, today: ISODate = todayLocal()): ISODate {
  const open = invoiceMonthFor(today, card)
  if (invoice === open) return today
  const { from, to } = invoicePeriod(invoice, card)
  return invoice < open ? to : from
}
