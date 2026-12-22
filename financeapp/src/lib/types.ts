import type { AccountType, Category, PaymentMethod } from './categories'
import type { ISODate, MonthKey } from './dates'

export interface Account {
  id: string
  name: string
  institution: string | null
  type: AccountType
  opening_balance_cents: number
  opening_date: ISODate
  archived: boolean
  /** Saldo calculado até hoje (não é editado à mão). */
  balance_cents: number
}

export interface CreditCard {
  id: string
  name: string
  limit_cents: number
  closing_day: number
  due_day: number
  payment_account_id: string | null
  archived: boolean
}

export type TransactionType = 'income' | 'expense' | 'transfer'

export interface Transaction {
  id: string
  type: TransactionType
  amount_cents: number
  description: string
  category: Category
  occurred_on: ISODate
  account_id: string | null
  card_id: string | null
  transfer_account_id: string | null
  invoice_month: MonthKey | null
  bill_occurrence_id: string | null
  income_occurrence_id: string | null
  payment_method: PaymentMethod | null
  created_at: string
  installment_group: string | null
  installment_number: number | null
  installment_total: number | null
  debt_id: string | null
}

export interface RecurringBill {
  id: string
  name: string
  amount_cents: number
  due_day: number
  category: Category
  account_id: string | null
  start_month: MonthKey
  end_month: MonthKey | null
  active: boolean
}

export type BillStatus = 'pending' | 'paid' | 'skipped'

export interface BillOccurrence {
  id: string
  recurring_bill_id: string
  month: MonthKey
  due_on: ISODate
  amount_cents: number
  status: BillStatus
  paid_transaction_id: string | null
  bill: Pick<RecurringBill, 'name' | 'category' | 'account_id' | 'due_day'>
}

export interface RecurringIncome {
  id: string
  name: string
  amount_cents: number
  day: number
  category: Category
  account_id: string | null
  start_month: MonthKey
  end_month: MonthKey | null
  active: boolean
}

export type IncomeStatus = 'pending' | 'received' | 'skipped'

export interface IncomeOccurrence {
  id: string
  recurring_income_id: string
  month: MonthKey
  expected_on: ISODate
  amount_cents: number
  status: IncomeStatus
  received_transaction_id: string | null
  income: Pick<RecurringIncome, 'name' | 'account_id'>
}

export interface TransactionPage {
  items: Transaction[]
  page: number
  pageSize: number
  total: number
}
