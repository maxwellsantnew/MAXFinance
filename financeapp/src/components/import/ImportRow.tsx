import { memo } from 'react'
import { CATEGORY_ICONS, EXPENSE_CATEGORIES, INCOME_CATEGORIES, type Category } from '@/lib/categories'
import { formatDateBR, formatDayMonth } from '@/lib/dates'
import type { ReviewRow } from './review'

interface Props {
  row: ReviewRow
  checked: boolean
  category: Category
  money: (cents: number) => string
  onCheck: (key: string, checked: boolean) => void
  onCategory: (key: string, category: Category) => void
}

function reason(row: ReviewRow): string | null {
  if (row.status === 'duplicate') return 'Já importado antes'
  if (row.status === 'similar' && row.match) return `Parece com "${row.match.description}" de ${formatDayMonth(row.match.occurred_on)}, que já está no app`
  if (row.status === 'invoice') return 'Parece pagamento de fatura. Para não contar duas vezes, registre em Bancos, na fatura do cartão'
  return null
}

function ImportRow({ row, checked, category, money, onCheck, onCategory }: Props) {
  const options = row.signed_cents > 0 ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  const why = reason(row)
  return (
    <li className="import-row">
      <label className="import-label">
        <input type="checkbox" className="check" checked={checked} disabled={row.status === 'duplicate'} onChange={(e) => onCheck(row.key, e.target.checked)} />
        <span className="flex-1 min-w-0">
          <span className={`block text-sm font-medium break-words ${checked ? '' : 'text-muted'}`}>{row.description}</span>
          <span className="block text-xs text-muted">{formatDateBR(row.occurred_on)}</span>
          {why && <span className="block text-xs text-warning mt-0.5">{why}</span>}
        </span>
        <span className={`text-sm font-bold whitespace-nowrap ${!checked ? 'text-muted' : row.signed_cents > 0 ? 'text-positive' : ''}`}>
          {row.signed_cents > 0 ? '+' : '-'}{money(Math.abs(row.signed_cents))}
        </span>
      </label>
      {checked && (
        <select className="fin-select compact import-category" aria-label={`Categoria de ${row.description}`} value={category}
          onChange={(e) => onCategory(row.key, e.target.value as Category)}>
          {options.map((c) => <option key={c} value={c}>{CATEGORY_ICONS[c]} {c}</option>)}
        </select>
      )}
    </li>
  )
}

export default memo(ImportRow)
