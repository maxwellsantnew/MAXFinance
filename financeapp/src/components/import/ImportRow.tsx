import { memo } from 'react'
import { CalendarCheck } from 'lucide-react'
import { CATEGORY_ICONS, EXPENSE_CATEGORIES, INCOME_CATEGORIES, type Category } from '@/lib/categories'
import { formatDateBR, formatDayMonth } from '@/lib/dates'
import { fold } from '@/lib/engine/importers'
import type { ReviewRow } from './review'

interface Props {
  row: ReviewRow
  checked: boolean
  category: Category
  /** A pessoa disse que esta linha não é a conta fixa. */
  refused: boolean
  money: (cents: number) => string
  onCheck: (key: string, checked: boolean) => void
  onCategory: (key: string, category: Category) => void
  onRefuse: (key: string, refused: boolean) => void
}

function reason(row: ReviewRow): string | null {
  if (row.status === 'duplicate') return 'Já importado antes. Marque só se for outra compra igual'
  if (row.status === 'installment') return `Parece uma parcela que você já lançou${row.match ? `: ${row.match.description}` : ''}`
  if (row.status === 'similar' && row.match) return `Parece com "${row.match.description}" de ${formatDayMonth(row.match.occurred_on)}, que já está no app`
  if (row.status === 'invoice') return 'Parece pagamento de fatura. Para não contar duas vezes, registre em Bancos, na fatura do cartão'
  return null
}

function settleText({ kind, name }: NonNullable<ReviewRow['settle']>, checked: boolean): string {
  if (kind === 'bill') return `Parece a conta fixa ${name}.${checked ? ' Ao importar, ela fica paga.' : ''}`
  const what = fold(name).startsWith('salario') ? 'Parece o seu' : 'Parece a renda fixa'
  return `${what} ${name}.${checked ? ' Ao importar, fica como recebido.' : ''}`
}

function ImportRow({ row, checked, category, refused, money, onCheck, onCategory, onRefuse }: Props) {
  const options = row.signed_cents > 0 ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  const why = reason(row)
  return (
    <li className="import-row">
      <label className="import-label">
        <input type="checkbox" className="check" checked={checked} onChange={(e) => onCheck(row.key, e.target.checked)} />
        <span className="flex-1 min-w-0">
          <span className={`block text-sm font-medium break-words ${checked ? '' : 'text-muted'}`}>{row.description}</span>
          <span className="block text-xs text-muted">{formatDateBR(row.occurred_on)}{row.bought_on && `, comprado em ${formatDateBR(row.bought_on)}`}</span>
          {why && <span className="block text-xs text-warning mt-0.5">{why}</span>}
        </span>
        <span className={`text-sm font-bold whitespace-nowrap ${!checked ? 'text-muted' : row.signed_cents > 0 ? 'text-positive' : ''}`}>
          {row.signed_cents > 0 ? '+' : '-'}{money(Math.abs(row.signed_cents))}
        </span>
      </label>
      {(row.settle || refused) && (
        <div className="flex items-center gap-2 pl-[34px] text-xs text-soft">
          <CalendarCheck size={14} aria-hidden className="flex-shrink-0" />
          <span className="flex-1 min-w-0 break-words">{row.settle ? settleText(row.settle, checked) : 'Vai entrar separado da conta ou renda fixa.'}</span>
          <button type="button" className="link-btn flex-shrink-0" aria-label={row.settle ? `Não é ${row.settle.name}` : `Desfazer: ${row.description}`}
            onClick={() => onRefuse(row.key, !refused)}>{row.settle ? 'Não é' : 'Desfazer'}</button>
        </div>
      )}
      {checked && !row.settle && (
        <select className="fin-select compact import-category" aria-label={`Categoria de ${row.description}`} value={category}
          onChange={(e) => onCategory(row.key, e.target.value as Category)}>
          {options.map((c) => <option key={c} value={c}>{CATEGORY_ICONS[c]} {c}</option>)}
        </select>
      )}
    </li>
  )
}

export default memo(ImportRow)
