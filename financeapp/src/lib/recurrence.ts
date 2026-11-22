/**
 * Contas fixas e rendas fixas: a partir dos itens recorrentes ativos, gera as
 * ocorrências de um mês. A gravação usa INSERT ... ON CONFLICT DO NOTHING com
 * UNIQUE (recorrente, mês), então abrir o mesmo mês várias vezes é seguro.
 */
import { addDays, dateInMonth, type ISODate, type MonthKey } from './dates'

interface RecurringBase {
  id: string
  amount_cents: number
  start_month: MonthKey
  end_month: MonthKey | null
  active: boolean
}

export interface RecurringBillLike extends RecurringBase {
  due_day: number
}

export interface RecurringIncomeLike extends RecurringBase {
  day: number
}

export function isActiveInMonth(item: RecurringBase, month: MonthKey): boolean {
  return item.active && item.start_month <= month && (item.end_month === null || item.end_month >= month)
}

export interface NewBillOccurrence {
  recurring_bill_id: string
  month: MonthKey
  due_on: ISODate
  amount_cents: number
}

export interface NewIncomeOccurrence {
  recurring_income_id: string
  month: MonthKey
  expected_on: ISODate
  amount_cents: number
}

export function billOccurrencesForMonth(bills: RecurringBillLike[], month: MonthKey): NewBillOccurrence[] {
  return bills
    .filter((b) => isActiveInMonth(b, month))
    .map((b) => ({
      recurring_bill_id: b.id,
      month,
      due_on: dateInMonth(month, b.due_day),
      amount_cents: b.amount_cents,
    }))
}

export function incomeOccurrencesForMonth(incomes: RecurringIncomeLike[], month: MonthKey): NewIncomeOccurrence[] {
  return incomes
    .filter((i) => isActiveInMonth(i, month))
    .map((i) => ({
      recurring_income_id: i.id,
      month,
      expected_on: dateInMonth(month, i.day),
      amount_cents: i.amount_cents,
    }))
}

export type BillDisplayStatus = 'paga' | 'pulada' | 'atrasada' | 'vence_hoje' | 'vence_em_breve' | 'pendente'

/**
 * Situação de uma conta considerando a DATA completa (mês e dia), e não só o dia:
 * uma conta de outubro ainda pendente em novembro está atrasada, mesmo que o dia
 * do vencimento seja maior que o dia de hoje.
 */
export function billDisplayStatus(
  occurrence: { status: 'pending' | 'paid' | 'skipped'; due_on: ISODate },
  today: ISODate,
  soonDays = 3,
): BillDisplayStatus {
  if (occurrence.status === 'paid') return 'paga'
  if (occurrence.status === 'skipped') return 'pulada'
  if (occurrence.due_on < today) return 'atrasada'
  if (occurrence.due_on === today) return 'vence_hoje'
  if (occurrence.due_on <= addDays(today, soonDays)) return 'vence_em_breve'
  return 'pendente'
}
