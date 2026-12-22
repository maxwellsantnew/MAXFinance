/**
 * O documento de dados do app. Fica inteiro dentro do cofre criptografado.
 *
 * Regras que valem para tudo aqui:
 *  - dinheiro é inteiro em centavos;
 *  - data é "AAAA-MM-DD" local e mês é "AAAA-MM";
 *  - saldo, fatura e "livre até o salário" NUNCA são gravados: são calculados.
 */
import { z } from 'zod'
import { ACCOUNT_TYPES, ALL_CATEGORIES, PAYMENT_METHODS } from '../categories'
import { isValidISODate, isValidMonthKey } from '../dates'
import { MAX_AMOUNT_CENTS } from '../money'

// Sem isso o zod testa `new Function`, que a política de segurança do app proíbe.
z.config({ jitless: true })

export const SCHEMA_VERSION = 1

const id = z.string().min(1).max(64)
const ref = id.nullable()
const isoDate = z.string().refine(isValidISODate, 'Data inválida')
const month = z.string().refine(isValidMonthKey, 'Mês inválido')
const amount = z.number().int().positive().max(MAX_AMOUNT_CENTS)
const cents = z.number().int().min(-100 * MAX_AMOUNT_CENTS).max(100 * MAX_AMOUNT_CENTS)
const day = z.number().int().min(1).max(31)
const text = (max: number) => z.string().max(max)
const timestamp = z.string().max(40)
const category = z.enum(ALL_CATEGORIES)

const accountRow = z.object({
  id, name: text(60), institution: text(30).nullable(), type: z.enum(ACCOUNT_TYPES),
  opening_balance_cents: cents, opening_date: isoDate, archived: z.boolean(), created_at: timestamp,
})

const cardRow = z.object({
  id, name: text(60), limit_cents: z.number().int().min(0).max(MAX_AMOUNT_CENTS), closing_day: day, due_day: day,
  payment_account_id: ref, archived: z.boolean(), created_at: timestamp,
})

const transactionRow = z.object({
  id, type: z.enum(['income', 'expense', 'transfer']), amount_cents: amount, description: text(160), category,
  occurred_on: isoDate, account_id: ref, card_id: ref, transfer_account_id: ref, invoice_month: month.nullable(),
  bill_occurrence_id: ref, income_occurrence_id: ref, payment_method: z.enum(PAYMENT_METHODS).nullable(),
  created_at: timestamp,
  /** Compra parcelada: todas as parcelas têm o mesmo grupo. */
  installment_group: ref.default(null),
  installment_number: z.number().int().min(1).max(420).nullable().default(null),
  installment_total: z.number().int().min(2).max(420).nullable().default(null),
  /** Pagamento de dívida: mês pago e quanto da parcela foi juros. */
  debt_id: ref.default(null),
  debt_month: month.nullable().default(null),
  debt_interest_cents: z.number().int().min(0).max(MAX_AMOUNT_CENTS).nullable().default(null),
  /** Marca do banco no extrato importado, para não importar duas vezes. */
  import_key: text(200).nullable().default(null),
})

const billRow = z.object({
  id, name: text(60), amount_cents: amount, due_day: day, category, account_id: ref,
  start_month: month, end_month: month.nullable(), active: z.boolean(), created_at: timestamp,
})

const billOccurrenceRow = z.object({
  id, recurring_bill_id: id, month, due_on: isoDate, amount_cents: amount,
  status: z.enum(['pending', 'paid', 'skipped']), paid_transaction_id: ref,
})

const incomeRow = z.object({
  id, name: text(60), amount_cents: amount, day, category, account_id: ref,
  start_month: month, end_month: month.nullable(), active: z.boolean(), created_at: timestamp,
})

const incomeOccurrenceRow = z.object({
  id, recurring_income_id: id, month, expected_on: isoDate, amount_cents: amount,
  status: z.enum(['pending', 'received', 'skipped']), received_transaction_id: ref,
})

export const DEBT_KINDS = ['emprestimo', 'financiamento', 'cartao', 'crediario', 'pessoa', 'outros'] as const

const debtRow = z.object({
  id, name: text(60), kind: z.enum(DEBT_KINDS),
  /** Saldo devedor atual. Muda a cada pagamento (juros do mês entram, parcela sai). */
  balance_cents: z.number().int().min(0).max(100 * MAX_AMOUNT_CENTS),
  /** Juros ao mês em centésimos de por cento: 2,5% = 250. */
  monthly_rate_bp: z.number().int().min(0).max(10_000),
  payment_cents: amount, due_day: day, account_id: ref,
  start_month: month, archived: z.boolean(), created_at: timestamp,
})

const goalRow = z.object({
  id, name: text(60), icon: text(8), target_cents: amount, deadline: month.nullable(),
  monthly_cents: z.number().int().min(0).max(MAX_AMOUNT_CENTS), account_id: ref, archived: z.boolean(), created_at: timestamp,
})

const goalEntryRow = z.object({
  id, goal_id: id, amount_cents: z.number().int().min(-MAX_AMOUNT_CENTS).max(MAX_AMOUNT_CENTS), occurred_on: isoDate, created_at: timestamp,
})

const limitRow = z.object({ category, amount_cents: amount })

export const THEMES = ['system', 'light', 'dark'] as const
export const PALETTES = ['petroleo', 'oceano', 'floresta', 'ameixa', 'vinho', 'grafite', 'ambar', 'rosa'] as const
export const HOME_BLOCKS = [
  'livre', 'resumo', 'saldos', 'pendentes', 'cartoes', 'liberdade', 'metas', 'limites', 'categorias', 'mensagem',
] as const
export type HomeBlockId = (typeof HOME_BLOCKS)[number]

const defaultHome = () => HOME_BLOCKS.map((block) => ({ id: block, visible: true }))

const settingsShape = z.object({
  theme: z.enum(THEMES).default('system'),
  palette: z.enum(PALETTES).default('petroleo'),
  mode: z.enum(['simples', 'completo']).default('completo'),
  home: z.array(z.object({ id: z.enum(HOME_BLOCKS), visible: z.boolean() })).max(40).default(defaultHome),
  hide_values: z.boolean().default(false),
  /** Folga que o "Livre até o salário" guarda. `null` = o app calcula. */
  safety_margin_cents: z.number().int().min(0).max(MAX_AMOUNT_CENTS).nullable().default(null),
  /** Bloqueia depois de tantos segundos fora do app. */
  autolock_seconds: z.number().int().min(0).max(3600).default(60),
  reminders: z
    .object({ enabled: z.boolean(), days_before: z.number().int().min(0).max(15), hour: z.number().int().min(0).max(23) })
    .default({ enabled: false, days_before: 1, hour: 9 }),
  backup_reminder_days: z.number().int().min(0).max(365).default(30),
})
export type Settings = z.infer<typeof settingsShape>

const backupStatus = z.object({
  created_at: timestamp,
  digest: text(64),
  /** Quando o app reabriu o arquivo e confirmou o conteúdo. */
  verified_at: timestamp.nullable(),
  transactions: z.number().int().min(0),
})

const MAX_ROWS = 200_000

export const vaultDataSchema = z.object({
  schema: z.literal(SCHEMA_VERSION),
  created_at: timestamp,
  display_name: text(60).nullable().default(null),
  settings: settingsShape.prefault({}),
  backup: backupStatus.nullable().default(null),
  accounts: z.array(accountRow).max(1000).default([]),
  credit_cards: z.array(cardRow).max(1000).default([]),
  transactions: z.array(transactionRow).max(MAX_ROWS).default([]),
  recurring_bills: z.array(billRow).max(5000).default([]),
  bill_occurrences: z.array(billOccurrenceRow).max(MAX_ROWS).default([]),
  recurring_incomes: z.array(incomeRow).max(5000).default([]),
  income_occurrences: z.array(incomeOccurrenceRow).max(MAX_ROWS).default([]),
  debts: z.array(debtRow).max(5000).default([]),
  goals: z.array(goalRow).max(5000).default([]),
  goal_entries: z.array(goalEntryRow).max(MAX_ROWS).default([]),
  limits: z.array(limitRow).max(100).default([]),
})

export type VaultData = z.infer<typeof vaultDataSchema>
export type AccountRow = VaultData['accounts'][number]
export type CardRow = VaultData['credit_cards'][number]
export type TransactionRow = VaultData['transactions'][number]
export type BillRow = VaultData['recurring_bills'][number]
export type BillOccurrenceRow = VaultData['bill_occurrences'][number]
export type IncomeRow = VaultData['recurring_incomes'][number]
export type IncomeOccurrenceRow = VaultData['income_occurrences'][number]
export type DebtRow = VaultData['debts'][number]
export type DebtKind = DebtRow['kind']
export type GoalRow = VaultData['goals'][number]
export type LimitRow = VaultData['limits'][number]

export const newId = () => crypto.randomUUID()

export function emptyData(now: Date = new Date()): VaultData {
  return vaultDataSchema.parse({ schema: SCHEMA_VERSION, created_at: now.toISOString() })
}

/** Blocos novos entram no fim; blocos que não existem mais saem. */
export function normalizeHome(home: Settings['home']): Settings['home'] {
  const seen = new Set<string>()
  const kept = home.filter((b) => (HOME_BLOCKS as readonly string[]).includes(b.id) && !seen.has(b.id) && seen.add(b.id))
  return [...kept, ...HOME_BLOCKS.filter((block) => !seen.has(block)).map((block) => ({ id: block, visible: true }))]
}

export class NewerSchemaError extends Error {
  constructor() {
    super('Estes dados foram gravados por uma versão mais nova do app. Atualize o MAXFinance para abrir.')
  }
}

/**
 * Dados lidos do próprio cofre. São autenticados, então aqui só completamos o
 * que versões anteriores não tinham.
 */
export function upgradeData(raw: unknown): VaultData {
  const version = (raw as { schema?: unknown } | null)?.schema
  if (typeof version === 'number' && version > SCHEMA_VERSION) throw new NewerSchemaError()
  const data = vaultDataSchema.parse(raw)
  data.settings.home = normalizeHome(data.settings.home)
  return data
}

/** Dados vindos de um arquivo: além do formato, confere se as ligações existem. */
export function validateImported(raw: unknown): VaultData {
  const data = upgradeData(raw)
  const ids = (rows: Array<{ id: string }>, label: string) => {
    const set = new Set(rows.map((r) => r.id))
    if (set.size !== rows.length) throw new Error(`Há itens repetidos em ${label}.`)
    return set
  }
  const accounts = ids(data.accounts, 'contas')
  const cards = ids(data.credit_cards, 'cartões')
  const bills = ids(data.recurring_bills, 'contas fixas')
  const incomes = ids(data.recurring_incomes, 'rendas fixas')
  const debts = ids(data.debts, 'dívidas')
  const goals = ids(data.goals, 'metas')
  ids(data.transactions, 'lançamentos')
  const known = (set: Set<string>, value: string | null) => value === null || set.has(value)
  const ok =
    data.transactions.every((t) =>
      known(accounts, t.account_id) && known(accounts, t.transfer_account_id) && known(cards, t.card_id) &&
      known(debts, t.debt_id) && (t.account_id !== null || t.card_id !== null)) &&
    data.credit_cards.every((c) => known(accounts, c.payment_account_id)) &&
    data.recurring_bills.every((b) => known(accounts, b.account_id)) &&
    data.recurring_incomes.every((i) => known(accounts, i.account_id)) &&
    data.bill_occurrences.every((o) => bills.has(o.recurring_bill_id)) &&
    data.income_occurrences.every((o) => incomes.has(o.recurring_income_id)) &&
    data.goal_entries.every((e) => goals.has(e.goal_id))
  if (!ok) throw new Error('O arquivo tem lançamentos ligados a contas que não existem nele.')
  return data
}
