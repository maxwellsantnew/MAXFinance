/** Monta os primeiros dados a partir das respostas das boas-vindas. Nada é gravado aqui. */
import { addMonths, dayOfMonth, monthKey, todayLocal, type ISODate } from '@/lib/dates'
import { createAccount, createIncome, setDisplayName } from '@/lib/engine/ledger'
import { emptyData, type VaultData } from '@/lib/engine/schema'
import { AppError } from '@/lib/errors'
import { parseBRL } from '@/lib/money'

export interface AccountAnswer {
  institution: string | null
  name: string
  balance: string
  /** O teclado de números do iPhone não tem o sinal de menos. */
  negative: boolean
}

export interface IncomeAnswer {
  name: string
  amount: string
  day: string
  /** Só vale quando o dia já chegou: o salário deste mês já está no saldo? */
  alreadyReceived: boolean
}

export function addFirstAccount(data: VaultData, answer: AccountAnswer, today: ISODate = todayLocal()) {
  const cents = answer.balance.trim() === '' ? 0 : parseBRL(answer.balance)
  if (cents === null) {
    throw new AppError('validation', 'Confira o saldo.', { opening_balance_cents: 'Escreva um valor como 1.234,56.' })
  }
  return createAccount(data, {
    name: answer.name, institution: answer.institution ?? 'outros', type: answer.institution === 'carteira' ? 'carteira' : 'corrente',
    opening_balance_cents: answer.negative ? -Math.abs(cents) : cents, opening_date: today,
  })
}

/** O dia do salário já chegou neste mês? Então é preciso saber se ele já está no saldo. */
export function needsReceivedAnswer(day: string, today: ISODate = todayLocal()): boolean {
  const n = Number(day)
  return Number.isInteger(n) && n >= 1 && n <= dayOfMonth(today)
}

export function addFirstIncome(data: VaultData, answer: IncomeAnswer, accountId: string, today: ISODate = todayLocal()) {
  const month = monthKey(today)
  // Já recebido = já está no saldo de hoje: só conta a partir do mês que vem.
  const skip = needsReceivedAnswer(answer.day, today) && answer.alreadyReceived
  return createIncome(data, {
    name: answer.name, amount_cents: parseBRL(answer.amount) ?? Number.NaN, day: Number(answer.day) || Number.NaN,
    account_id: accountId, start_month: skip ? addMonths(month, 1) : month,
  })
}

export function buildFirstData(name: string, account: AccountAnswer, income: IncomeAnswer | null, today: ISODate = todayLocal()): VaultData {
  const data = emptyData()
  if (name.trim()) setDisplayName(data, { display_name: name })
  const { id } = addFirstAccount(data, account, today)
  if (income) addFirstIncome(data, income, id, today)
  return data
}
