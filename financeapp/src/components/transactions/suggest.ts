/**
 * Sugere categoria, conta e forma de pagamento pelo que a própria pessoa já
 * lançou. Tudo é calculado na hora, no aparelho.
 */
import type { Category, PaymentMethod } from '@/lib/categories'
import { fold, guessCategory } from '@/lib/engine/importers'
import type { TransactionRow } from '@/lib/engine/schema'
import type { Source } from '@/components/ui/SourceSelect'

export interface Suggestion {
  category: Category
  /** Só quando veio do histórico. */
  source: Source
  payment_method: PaymentMethod | null
  from: 'historico' | 'palavra'
}

type Kind = 'expense' | 'income'
export type History = Record<Kind, Map<string, TransactionRow>>

/** Palavras que aparecem em qualquer extrato e não dizem o que foi comprado. */
const GENERIC = new Set(
  ('pix enviado enviada recebido recebida compra pagamento pagto pgto de do da dos das no na em com para por a o e cartao debito credito ' +
    'transferencia boleto ted doc qr code loja').split(' '),
)

/**
 * Do mais exato para o mais solto: texto inteiro, duas primeiras palavras, uma
 * palavra. "Mercado Bom" combina com "Mercado", mas não com "Mercado Livre".
 */
function keysOf(description: string) {
  const words = fold(description).replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean)
  const useful = words.filter((w) => !GENERIC.has(w) && w.length > 1)
  const first = useful[0]?.length >= 4 ? useful[0] : null
  const single = useful.length === 1
  const exact = words.length > 0 ? [`=${words.join(' ')}`] : []
  const pair = useful.length >= 2 ? [`2${useful.slice(0, 2).join(' ')}`] : []
  return {
    stored: [...exact, ...pair, ...(first ? [`*${first}`, ...(single ? [`1${first}`] : [])] : [])],
    wanted: [...exact, ...pair, ...(first ? [`1${first}`, ...(single ? [`*${first}`] : [])] : [])],
  }
}

/** Prepara o histórico uma vez; depois cada consulta é imediata. */
export function indexHistory(rows: TransactionRow[]): History {
  const history: History = { expense: new Map(), income: new Map() }
  for (const row of rows) {
    if (row.type === 'transfer' || row.category === 'ajuste' || row.debt_id) continue
    const map = history[row.type]
    for (const key of keysOf(row.description).stored) {
      const known = map.get(key)
      if (!known || known.occurred_on <= row.occurred_on) map.set(key, row)
    }
  }
  return history
}

export function suggest(history: History, description: string, type: Kind): Suggestion | null {
  for (const key of keysOf(description).wanted) {
    const row = history[type].get(key)
    if (!row) continue
    return {
      category: row.category, payment_method: row.payment_method, from: 'historico',
      source: row.card_id ? { kind: 'card', id: row.card_id } : row.account_id ? { kind: 'account', id: row.account_id } : null,
    }
  }
  if (type === 'income') return null
  const category = guessCategory(description, false)
  return category === 'outros' ? null : { category, source: null, payment_method: null, from: 'palavra' }
}
