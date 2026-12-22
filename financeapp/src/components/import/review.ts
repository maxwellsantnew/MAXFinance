/** Regras da conferência do extrato: tudo puro, para poder testar. */
import { indexHistory, suggest } from '@/components/transactions/suggest'
import type { Source } from '@/components/ui/SourceSelect'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, type Category } from '@/lib/categories'
import { addDays, daysBetween, monthKey, type ISODate, type MonthKey } from '@/lib/dates'
import {
  fold, guessCategory, importedBefore, importStatement, placeOnCard, type ImportLine, type ImportTarget, type StatementRow,
} from '@/lib/engine/importers'
import { billAction, incomeAction, missingOccurrences } from '@/lib/engine/ledger'
import { newId, type BillOccurrenceRow, type IncomeOccurrenceRow, type TransactionRow, type VaultData } from '@/lib/engine/schema'
import { AppError } from '@/lib/errors'

/**
 * new: entra marcada. settle: é uma conta ou renda fixa em aberto, entra marcada e
 * dá baixa nela. duplicate: já veio de um extrato. similar: parece com algo lançado
 * à mão. installment: parcela de uma compra parcelada feita no app. invoice:
 * pagamento de fatura, que contaria o gasto duas vezes.
 */
export type RowStatus = 'new' | 'settle' | 'duplicate' | 'similar' | 'installment' | 'invoice'

/** Uma conta ou renda fixa em aberto. Ela pode ainda não ter sido gerada, então não há id. */
export interface Pending {
  kind: 'bill' | 'income'
  recurring_id: string
  month: MonthKey
  name: string
}
export interface ReviewRow extends StatementRow {
  /** Já com o sinal trocado, se for o caso. */
  signed_cents: number
  category: Category
  status: RowStatus
  match: TransactionRow | null
  settle: Pending | null
}

const SIMILAR_DAYS = 3
/** Banco processa conta e salário alguns dias antes ou depois do vencimento. */
const SETTLE_DAYS = 5
/** Conta de luz varia: aceita até 10% de diferença, mas só quando o nome também combina. */
const SETTLE_DRIFT = 0.1

const COMMON = new Set('com conta contas credito das debito dos fixa mensal mensalidade pagamento pagto para parcela pix plano renda boleto'.split(' '))
const wordsOf = (text: string) => fold(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !COMMON.has(w))
function sharesName(description: string, name: string): boolean {
  const words = new Set(wordsOf(description))
  return wordsOf(name).some((w) => words.has(w))
}

/** Fatura costuma mostrar compra com valor positivo: quase tudo positivo pede a troca do sinal. */
export function shouldInvert(rows: StatementRow[], target: Source): boolean {
  return target?.kind === 'card' && rows.filter((r) => r.amount_cents > 0).length > rows.length * 0.8
}

/** Número do banco no arquivo OFX. */
const BANKS: Record<string, string> = {
  '260': 'nubank', '341': 'itau', '237': 'bradesco', '1': 'bb', '104': 'caixa', '77': 'inter', '336': 'c6', '33': 'santander', '102': 'xp', '348': 'xp',
}

/** Palpite de destino: cartão se o arquivo diz que é fatura, a conta do mesmo banco ou a última que recebeu um extrato. */
export function guessTarget(data: VaultData, text: string): Source {
  const accounts = data.accounts.filter((a) => !a.archived)
  const cards = data.credit_cards.filter((c) => !c.archived)
  if (/<CREDITCARDMSGSRSV1>|<CCSTMTRS>/i.test(text)) return cards.length === 1 ? { kind: 'card', id: cards[0].id } : null
  const bank = BANKS[/<BANKID>\s*0*(\d+)/i.exec(text)?.[1] ?? '']
  const same = bank ? accounts.filter((a) => a.institution === bank) : []
  if (same.length === 1) return { kind: 'account', id: same[0].id }
  if (accounts.length === 1 && cards.length === 0) return { kind: 'account', id: accounts[0].id }
  return null
}

/** Quanto o lançamento mexe na conta ou no cartão escolhido, com sinal. */
function effectOn(t: TransactionRow, target: NonNullable<Source>): number | null {
  if (target.kind === 'card') return t.card_id !== target.id ? null : t.type === 'expense' ? -t.amount_cents : t.amount_cents
  if (t.account_id === target.id) return t.type === 'income' ? t.amount_cents : -t.amount_cents
  return t.transfer_account_id === target.id ? t.amount_cents : null
}

function isInvoicePayment(description: string, signed: number, target: NonNullable<Source>, hasCards: boolean): boolean {
  const text = fold(description)
  const paying = /\b(pag|pagto|pgto|pagamento)\b/.test(text)
  if (target.kind === 'card') return signed > 0 && paying
  return hasCards && signed < 0 && (/\bfatura\b/.test(text) || (paying && /\bcartao\b/.test(text)))
}

type Open = Pending & { on: ISODate; amount_cents: number }

/** Contas e rendas fixas em aberto de um mês, também as que o app ainda não gerou. */
function openIn(data: VaultData, month: MonthKey): Open[] {
  const missing = missingOccurrences(data, month)
  const nameOf = (rows: Array<{ id: string; name: string }>, id: string) => rows.find((r) => r.id === id)?.name ?? ''
  const pending = <T extends { month: MonthKey; status: string }>(rows: T[]) => rows.filter((o) => o.month === month && o.status === 'pending')
  return [
    ...[...pending(data.bill_occurrences), ...missing.bills].map((o) => ({
      kind: 'bill' as const, recurring_id: o.recurring_bill_id, month, name: nameOf(data.recurring_bills, o.recurring_bill_id), on: o.due_on, amount_cents: o.amount_cents,
    })),
    ...[...pending(data.income_occurrences), ...missing.incomes].map((o) => ({
      kind: 'income' as const, recurring_id: o.recurring_income_id, month, name: nameOf(data.recurring_incomes, o.recurring_income_id), on: o.expected_on, amount_cents: o.amount_cents,
    })),
  ]
}

interface Pair { row: ReviewRow; open: Open; diff: number; days: number }

/** Junta linhas do extrato com contas em aberto: as combinações melhores primeiro, cada conta uma vez só. */
function settler(data: VaultData, onCard: boolean) {
  const months = new Map<MonthKey, Open[]>()
  const taken = new Set<Open>()
  const near = (row: ReviewRow) => [...new Set([-SETTLE_DAYS, SETTLE_DAYS].map((n) => monthKey(addDays(row.occurred_on, n))))].flatMap((month) => {
    const found = months.get(month) ?? openIn(data, month)
    months.set(month, found)
    return found
  })
  return (rows: ReviewRow[], byName: boolean): Map<string, Open> => {
    const pairs = rows.flatMap((row) => near(row).flatMap((open): Pair[] => {
      const diff = Math.abs(Math.abs(row.signed_cents) - open.amount_cents)
      const days = Math.abs(daysBetween(open.on, row.occurred_on))
      // Renda fixa cai em conta, nunca em cartão.
      const side = row.signed_cents < 0 ? open.kind === 'bill' : open.kind === 'income' && !onCard
      const fits = byName ? diff <= open.amount_cents * SETTLE_DRIFT && sharesName(row.description, open.name) : diff === 0
      return side && fits && days <= SETTLE_DAYS && !taken.has(open) ? [{ row, open, diff, days }] : []
    }))
    const chosen = new Map<string, Open>()
    for (const { row, open } of pairs.sort((a, b) => a.diff - b.diff || a.days - b.days)) {
      if (taken.has(open) || chosen.has(row.key)) continue
      taken.add(open)
      chosen.set(row.key, open)
    }
    return chosen
  }
}

/** `refused`: linhas em que a pessoa disse que não é a conta fixa. */
export function buildReview(
  data: VaultData, statement: StatementRow[], target: NonNullable<Source>, invert: boolean, refused: ReadonlySet<string> = new Set(),
): ReviewRow[] {
  const card = target.kind === 'card' ? data.credit_cards.find((c) => c.id === target.id) : undefined
  const rows = card ? placeOnCard(statement, card) : statement
  const isKnown = importedBefore(data, card ? { card_id: target.id } : { account_id: target.id })
  const history = indexHistory(data.transactions)
  const result = rows.map((row): ReviewRow => {
    const signed = invert ? -row.amount_cents : row.amount_cents
    const income = signed > 0
    const allowed: readonly Category[] = income ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
    const hinted = suggest(history, row.description, income ? 'income' : 'expense')?.category
    const category = hinted && allowed.includes(hinted) ? hinted : guessCategory(row.description, income)
    return { ...row, signed_cents: signed, category, match: null, settle: null, status: isKnown(row) ? 'duplicate' : 'new' }
  })

  // O que já veio deste arquivo não serve para explicar outra linha dele.
  const inFile = new Set(result.flatMap((r) => (r.status === 'duplicate' && r.old_key ? [r.key, r.old_key] : [r.key])))
  const byAmount = new Map<number, TransactionRow[]>()
  for (const t of data.transactions) {
    const effect = effectOn(t, target)
    if (effect === null || (t.import_key && inFile.has(t.import_key))) continue
    byAmount.set(effect, [...(byAmount.get(effect) ?? []), t])
  }
  const used = new Set<string>()
  const find = (candidates: TransactionRow[] = [], test: (t: TransactionRow) => boolean) => {
    const found = candidates.find((t) => !used.has(t.id) && test(t)) ?? null
    if (found) used.add(found.id)
    return found
  }
  const isClose = (row: ReviewRow) => (t: TransactionRow) =>
    Math.abs(daysBetween(t.occurred_on, row.occurred_on)) <= (t.bill_occurrence_id || t.income_occurrence_id ? SETTLE_DAYS : SIMILAR_DAYS)
  const left = () => result.filter((r) => r.status === 'new')
  const mark = (row: ReviewRow, status: RowStatus, match: TransactionRow | null) => { if (match) Object.assign(row, { status, match }) }

  const plans = card ? data.transactions.filter((t) => t.card_id === card.id && t.installment_group) : []
  for (const row of left()) {
    // Na mesma parcela, o banco pode pôr os centavos que sobram em outra ordem.
    const cents = (t: TransactionRow) => (t.installment_number === row.installment?.number && t.installment_total === row.installment?.total ? t.installment_total ?? 1 : 1)
    mark(row, 'installment', find(plans, (t) => t.invoice_month === row.invoice_month && Math.abs(t.amount_cents + row.signed_cents) < cents(t)))
  }
  const settle = settler(data, !!card)
  const settleAll = (byName: boolean) => {
    const matches = settle(left().filter((r) => !refused.has(r.key)), byName)
    for (const row of left()) {
      const open = matches.get(row.key)
      if (!open) continue
      const { kind, recurring_id, month, name } = open
      // A pessoa já lançou esta conta à mão, sem dar baixa na conta fixa.
      const typed = byName ? find(byAmount.get(row.signed_cents), (t) => isClose(row)(t) && sharesName(t.description, name)) : null
      if (typed) mark(row, 'similar', typed)
      else Object.assign(row, { status: 'settle', settle: { kind, recurring_id, month, name } })
    }
  }
  settleAll(true)
  for (const row of left()) mark(row, 'similar', find(byAmount.get(row.signed_cents), isClose(row)))
  for (const row of left()) if (isInvoicePayment(row.description, row.signed_cents, target, data.credit_cards.length > 0)) row.status = 'invoice'
  settleAll(false)
  return result
}

export interface ImportRequest {
  rows: Array<ImportLine & { settle?: Pending | null }>
  target: NonNullable<Source>
  invert: boolean
}

/** Baixa feita em uma conta ou renda fixa: o valor de antes e se ela foi gerada na hora. */
interface Settled { kind: Pending['kind']; id: string; amount_cents: number; created: boolean }

/** O que a importação mudou, para poder desfazer. */
export interface ImportResult { ids: string[]; settled: Settled[] }

const CHANGED = 'Uma conta fixa desta lista mudou. Nada foi importado. Confira a lista e tente de novo.'

/** A conta ou renda do mês. Se o app não foi aberto naquele mês, gera só ela: gerar todas encheria o app de atrasadas. */
function occurrenceOf(data: VaultData, { kind, recurring_id, month }: Pending): { row: BillOccurrenceRow | IncomeOccurrenceRow; created: boolean } {
  const missing = missingOccurrences(data, month)
  if (kind === 'bill') {
    const mine = (o: { recurring_bill_id: string; month: MonthKey }) => o.recurring_bill_id === recurring_id && o.month === month
    const found = data.bill_occurrences.find(mine)
    if (found) return { row: found, created: false }
    const fresh = missing.bills.find(mine)
    if (fresh) return { row: data.bill_occurrences[data.bill_occurrences.push({ ...fresh, id: newId(), status: 'pending', paid_transaction_id: null }) - 1], created: true }
  } else {
    const mine = (o: { recurring_income_id: string; month: MonthKey }) => o.recurring_income_id === recurring_id && o.month === month
    const found = data.income_occurrences.find(mine)
    if (found) return { row: found, created: false }
    const fresh = missing.incomes.find(mine)
    if (fresh) return { row: data.income_occurrences[data.income_occurrences.push({ ...fresh, id: newId(), status: 'pending', received_transaction_id: null }) - 1], created: true }
  }
  throw new AppError('conflict', CHANGED)
}

/** Dá baixa na conta ou renda fixa em vez de criar um segundo lançamento. */
function settlePending(data: VaultData, line: StatementRow, pending: Pending, ref: ImportTarget): Settled {
  const { row, created } = occurrenceOf(data, pending)
  if (row.status !== 'pending') throw new AppError('conflict', CHANGED)
  const before = row.amount_cents
  const amount_cents = Math.abs(line.amount_cents)
  if (pending.kind === 'bill') billAction(data, row.id, 'pay', { ...ref, paid_on: line.occurred_on, amount_cents })
  else incomeAction(data, row.id, 'receive', { ...ref, received_on: line.occurred_on, amount_cents })
  // A marca do banco fica no pagamento: importar o mesmo arquivo de novo reconhece a linha.
  data.transactions[data.transactions.length - 1].import_key = line.key
  return { kind: pending.kind, id: row.id, amount_cents: before, created }
}

/** Lança as linhas escolhidas e devolve o que mudou, para poder desfazer. */
export function runImport(data: VaultData, { rows, target, invert }: ImportRequest): ImportResult {
  const ref = { [target.kind === 'card' ? 'card_id' : 'account_id']: target.id }
  const before = data.transactions.length
  const settled = rows.flatMap((r) => (r.settle ? [settlePending(data, r, r.settle, ref)] : []))
  importStatement(data, rows.filter((r) => !r.settle), { ...ref, invert })
  return { ids: data.transactions.slice(before).map((t) => t.id), settled }
}

export function undoImport(data: VaultData, { ids, settled }: ImportResult) {
  const gone = new Set(ids)
  for (const { kind, id, amount_cents, created } of settled) {
    const rows: Array<{ id: string; amount_cents: number }> = kind === 'bill' ? data.bill_occurrences : data.income_occurrences
    const at = rows.findIndex((o) => o.id === id)
    // Se a baixa já foi desfeita e refeita em outra tela, ela não é mais desta importação.
    if (!data.transactions.some((t) => gone.has(t.id) && (t.bill_occurrence_id === id || t.income_occurrence_id === id)) || at < 0) continue
    if (kind === 'bill') billAction(data, id, 'unpay')
    else incomeAction(data, id, 'unreceive')
    if (created) rows.splice(at, 1)
    else rows[at].amount_cents = amount_cents
  }
  data.transactions = data.transactions.filter((t) => !gone.has(t.id))
}
