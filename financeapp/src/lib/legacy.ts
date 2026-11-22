/**
 * Conversão dos dados da versão antiga (localStorage) para o modelo novo.
 * Roda no servidor, depois de validar o JSON enviado pelo navegador.
 */
import { z } from 'zod'
import { ALL_CATEGORIES, BILL_CATEGORIES, EXPENSE_CATEGORIES, type Category } from './categories'
import { addDays, dateInMonth, isValidMonthKey, monthKey, todayLocal, type ISODate, type MonthKey } from './dates'
import { invoiceMonthFor } from './invoice'
import { MAX_AMOUNT_CENTS, reaisToCents } from './money'

const LIMIT = 20_000
const looseString = z.string().max(500).catch('')
const looseNumber = z.number().finite().catch(0)

export const legacyStateSchema = z.object({
  transactions: z
    .array(
      z.object({
        type: z.enum(['expense', 'income']).catch('expense'),
        amount: looseNumber,
        description: looseString,
        category: looseString,
        date: looseString,
        paymentMethod: looseString,
      }),
    )
    .max(LIMIT)
    .catch([]),
  bills: z
    .array(
      z.object({
        name: looseString,
        amount: looseNumber,
        dueDay: looseNumber,
        category: looseString,
        paid: z.boolean().catch(false),
        month: looseString,
      }),
    )
    .max(LIMIT)
    .catch([]),
  creditCards: z
    .array(
      z.object({
        name: looseString,
        limit: looseNumber,
        used: looseNumber,
        dueDay: looseNumber,
        closingDay: looseNumber,
      }),
    )
    .max(200)
    .catch([]),
  banks: z
    .array(
      z.object({
        name: looseString,
        balance: looseNumber,
        type: looseString,
        icon: looseString,
      }),
    )
    .max(200)
    .catch([]),
  monthlyIncome: looseNumber,
  userName: looseString,
})
export type LegacyState = z.infer<typeof legacyStateSchema>

export interface ImportRows {
  display_name: string | null
  accounts: Array<{
    id: string; name: string; institution: string | null; type: string
    opening_balance_cents: number; opening_date: ISODate; archived: boolean
  }>
  credit_cards: Array<{
    id: string; name: string; limit_cents: number; closing_day: number; due_day: number
    payment_account_id: string | null
  }>
  recurring_bills: Array<{
    id: string; name: string; amount_cents: number; due_day: number; category: string
    account_id: null; start_month: MonthKey; end_month: null; active: boolean
  }>
  bill_occurrences: Array<{
    id: string; recurring_bill_id: string; month: MonthKey; due_on: ISODate
    amount_cents: number; status: 'pending' | 'paid'
  }>
  recurring_incomes: Array<{
    id: string; name: string; amount_cents: number; day: number; account_id: string | null
    start_month: MonthKey; end_month: null; active: boolean
  }>
  transactions: Array<{
    id: string; type: 'income' | 'expense'; amount_cents: number; description: string
    category: string; occurred_on: ISODate; account_id: string | null; card_id: string | null
    invoice_month: MonthKey | null; payment_method: string | null
  }>
  notes: string[]
}

const INSTITUTION_MAP: Record<string, string> = {
  nubank: 'nubank', itaú: 'itau', itau: 'itau', bradesco: 'bradesco', bb: 'bb', caixa: 'caixa',
  inter: 'inter', c6: 'c6', santander: 'santander', xp: 'xp',
}
const ACCOUNT_TYPE_MAP: Record<string, string> = {
  corrente: 'corrente', poupança: 'poupanca', poupanca: 'poupanca', investimento: 'investimento',
}
const PAYMENT_MAP: Record<string, string> = {
  pix: 'pix', dinheiro: 'dinheiro', débito: 'debito', debito: 'debito', crédito: 'credito', credito: 'credito',
}

const text = (s: string, max: number, fallback: string) => s.trim().slice(0, max) || fallback
const validAmount = (cents: number | null): cents is number => cents !== null && cents > 0 && cents <= MAX_AMOUNT_CENTS
const clampDay = (n: number, fallback: number) => (Number.isInteger(n) && n >= 1 && n <= 31 ? n : fallback)

function pickCategory(value: string, allowed: readonly string[], fallback: Category): string {
  return allowed.includes(value) ? value : fallback
}

/** Data local (São Paulo) de um carimbo de tempo antigo em UTC; corrige o bug de fuso. */
function legacyDate(value: string, fallback: ISODate): ISODate {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? fallback : todayLocal(d)
}

export function convertLegacyState(
  state: LegacyState,
  now: Date = new Date(),
  newId: () => string = () => crypto.randomUUID(),
): ImportRows {
  const today = todayLocal(now)
  const currentMonth = monthKey(today)
  const rows: ImportRows = {
    display_name: state.userName.trim().slice(0, 60) || null,
    accounts: [], credit_cards: [], recurring_bills: [], bill_occurrences: [],
    recurring_incomes: [], transactions: [], notes: [],
  }

  // Bancos -> contas, com o saldo antigo como saldo de abertura de hoje.
  for (const bank of state.banks) {
    const balance = reaisToCents(bank.balance)
    rows.accounts.push({
      id: newId(),
      name: text(bank.name, 60, 'Conta'),
      institution: INSTITUTION_MAP[bank.icon.toLowerCase()] ?? 'outros',
      type: ACCOUNT_TYPE_MAP[bank.type.toLowerCase()] ?? 'corrente',
      opening_balance_cents: balance === null ? 0 : Math.max(-MAX_AMOUNT_CENTS, Math.min(balance, 100 * MAX_AMOUNT_CENTS)),
      opening_date: today,
      archived: false,
    })
  }
  const defaultAccountId = rows.accounts[0]?.id ?? null

  // Transações antigas não tinham conta. Elas vão para uma conta arquivada
  // "Histórico importado", aberta amanhã com saldo zero: entram nos gráficos e no
  // histórico dos meses, mas não alteram o saldo atual dos bancos importados.
  const validTx = state.transactions
    .map((t) => ({ ...t, cents: reaisToCents(t.amount) }))
    .filter((t) => validAmount(t.cents))
  if (validTx.length > 0) {
    const historyId = newId()
    rows.accounts.push({
      id: historyId, name: 'Histórico importado', institution: 'carteira', type: 'carteira',
      opening_balance_cents: 0, opening_date: addDays(today, 1), archived: true,
    })
    for (const t of validTx) {
      rows.transactions.push({
        id: newId(),
        type: t.type,
        amount_cents: t.cents as number,
        description: text(t.description, 120, 'Sem descrição'),
        category: t.type === 'income'
          ? pickCategory(t.category, ['receita', 'investimento', 'outros'], 'receita')
          : pickCategory(t.category, EXPENSE_CATEGORIES, 'outros'),
        occurred_on: legacyDate(t.date, today),
        account_id: historyId,
        card_id: null,
        invoice_month: null,
        payment_method: PAYMENT_MAP[t.paymentMethod.toLowerCase()] ?? null,
      })
    }
    rows.notes.push(`${validTx.length} lançamento(s) antigo(s) foram para a conta arquivada "Histórico importado".`)
  }

  // Cartões. O valor "usado" antigo vira uma compra na fatura aberta.
  for (const card of state.creditCards) {
    const limit = reaisToCents(card.limit)
    const cycle = { closing_day: clampDay(card.closingDay, 1), due_day: clampDay(card.dueDay, 10) }
    const id = newId()
    rows.credit_cards.push({
      id,
      name: text(card.name, 60, 'Cartão'),
      limit_cents: limit !== null && limit >= 0 && limit <= MAX_AMOUNT_CENTS ? limit : 0,
      ...cycle,
      payment_account_id: defaultAccountId,
    })
    const used = reaisToCents(card.used)
    if (validAmount(used)) {
      rows.transactions.push({
        id: newId(), type: 'expense', amount_cents: used, description: 'Saldo da fatura importado',
        category: 'cartão', occurred_on: today, account_id: null, card_id: id,
        invoice_month: invoiceMonthFor(today, cycle), payment_method: 'credito',
      })
    }
  }

  // Contas do mês -> contas fixas (agrupadas por nome, dia e categoria) + ocorrências.
  const groups = new Map<string, LegacyState['bills']>()
  for (const bill of state.bills) {
    if (!isValidMonthKey(bill.month) || !validAmount(reaisToCents(bill.amount))) continue
    const key = `${bill.name.trim().toLowerCase()}|${clampDay(bill.dueDay, 10)}|${bill.category}`
    groups.set(key, [...(groups.get(key) ?? []), bill])
  }
  const billCategories = [...new Set<string>([...BILL_CATEGORIES, ...EXPENSE_CATEGORIES])]
  for (const bills of groups.values()) {
    const sorted = [...bills].sort((a, b) => a.month.localeCompare(b.month))
    const latest = sorted[sorted.length - 1]
    const dueDay = clampDay(latest.dueDay, 10)
    const id = newId()
    rows.recurring_bills.push({
      id,
      name: text(latest.name, 60, 'Conta'),
      amount_cents: reaisToCents(latest.amount) as number,
      due_day: dueDay,
      category: pickCategory(latest.category, billCategories, 'outros'),
      account_id: null,
      start_month: sorted[0].month,
      end_month: null,
      active: true,
    })
    const seen = new Set<string>()
    for (const b of sorted) {
      if (seen.has(b.month)) continue
      seen.add(b.month)
      rows.bill_occurrences.push({
        id: newId(), recurring_bill_id: id, month: b.month, due_on: dateInMonth(b.month, dueDay),
        amount_cents: reaisToCents(b.amount) as number, status: b.paid ? 'paid' : 'pending',
      })
    }
  }

  // Renda mensal fixa -> renda recorrente a partir deste mês.
  const income = reaisToCents(state.monthlyIncome)
  if (validAmount(income)) {
    rows.recurring_incomes.push({
      id: newId(), name: 'Renda mensal', amount_cents: income, day: 1,
      account_id: defaultAccountId, start_month: currentMonth, end_month: null, active: true,
    })
    rows.notes.push('A renda mensal virou uma renda fixa com recebimento no dia 1. Ajuste o dia em Contas, se precisar.')
  }

  // Categoria final sempre válida para o banco.
  for (const t of rows.transactions) {
    if (!(ALL_CATEGORIES as readonly string[]).includes(t.category)) t.category = 'outros'
  }
  return rows
}
