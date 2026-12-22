/** Regras da conferência do extrato: tudo puro, para poder testar. */
import { indexHistory, suggest } from '@/components/transactions/suggest'
import type { Source } from '@/components/ui/SourceSelect'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, type Category } from '@/lib/categories'
import { daysBetween } from '@/lib/dates'
import { duplicateKeys, fold, guessCategory, importStatement, type StatementRow } from '@/lib/engine/importers'
import type { TransactionRow, VaultData } from '@/lib/engine/schema'
import { invoiceMonthFor } from '@/lib/invoice'

/**
 * new: entra marcada. duplicate: já veio de um extrato. similar: parece com algo
 * lançado à mão. invoice: pagamento de fatura, que contaria o gasto duas vezes.
 */
export type RowStatus = 'new' | 'duplicate' | 'similar' | 'invoice'
export interface ReviewRow extends StatementRow {
  /** Já com o sinal trocado, se for o caso. */
  signed_cents: number
  category: Category
  status: RowStatus
  match: TransactionRow | null
}

const SIMILAR_DAYS = 3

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

export function buildReview(data: VaultData, rows: StatementRow[], target: NonNullable<Source>, invert: boolean): ReviewRow[] {
  const ref = target.kind === 'card' ? { card_id: target.id } : { account_id: target.id }
  const known = duplicateKeys(data, ref)
  const inFile = new Set(rows.map((r) => r.key))
  const card = target.kind === 'card' ? data.credit_cards.find((c) => c.id === target.id) : undefined
  const history = indexHistory(data.transactions)

  const byAmount = new Map<number, TransactionRow[]>()
  for (const t of data.transactions) {
    const effect = effectOn(t, target)
    if (effect === null || (t.import_key && inFile.has(t.import_key))) continue
    byAmount.set(effect, [...(byAmount.get(effect) ?? []), t])
  }
  const used = new Set<string>()
  const findSimilar = (row: StatementRow, signed: number) => {
    const near = (t: TransactionRow) =>
      !used.has(t.id) && (Math.abs(daysBetween(t.occurred_on, row.occurred_on)) <= SIMILAR_DAYS ||
        // Parcela já lançada: vale a fatura, porque o banco pode mostrar a data da compra.
        (!!card && !!t.installment_group && t.invoice_month === invoiceMonthFor(row.occurred_on, card)))
    const found = byAmount.get(signed)?.find(near) ?? null
    if (found) used.add(found.id)
    return found
  }

  return rows.map((row): ReviewRow => {
    const signed = invert ? -row.amount_cents : row.amount_cents
    const income = signed > 0
    const allowed: readonly Category[] = income ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
    const hinted = suggest(history, row.description, income ? 'income' : 'expense')?.category
    const category = hinted && allowed.includes(hinted) ? hinted : guessCategory(row.description, income)
    const base = { ...row, signed_cents: signed, category, match: null }
    if (known.has(row.key)) return { ...base, status: 'duplicate' }
    const match = findSimilar(row, signed)
    if (match) return { ...base, status: 'similar', match }
    if (isInvoicePayment(row.description, signed, target, data.credit_cards.length > 0)) return { ...base, status: 'invoice' }
    return { ...base, status: 'new' }
  })
}

export interface ImportRequest {
  rows: Array<StatementRow & { category: Category }>
  target: NonNullable<Source>
  invert: boolean
}

/** Lança as linhas escolhidas e devolve quais foram criadas, para poder desfazer. */
export function runImport(data: VaultData, { rows, target, invert }: ImportRequest): string[] {
  const before = data.transactions.length
  importStatement(data, rows, { [target.kind === 'card' ? 'card_id' : 'account_id']: target.id, invert })
  return data.transactions.slice(before).map((t) => t.id)
}

export function undoImport(data: VaultData, ids: string[]) {
  const gone = new Set(ids)
  data.transactions = data.transactions.filter((t) => !gone.has(t.id))
}
