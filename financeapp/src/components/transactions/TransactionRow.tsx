import { CATEGORY_COLORS, CATEGORY_ICONS, PAYMENT_METHOD_LABELS } from '@/lib/categories'
import { monthLabel } from '@/lib/dates'
import type { Transaction } from '@/lib/types'

interface Props {
  transaction: Transaction
  /** Nome da conta ou do cartão pelo id. */
  names: Map<string, string>
  money: (cents: number) => string
  onOpen: (t: Transaction) => void
}

function details(t: Transaction, names: Map<string, string>): string {
  const name = (id: string | null) => names.get(id ?? '')
  if (t.type === 'transfer') return `${name(t.account_id) ?? 'Conta'} para ${name(t.card_id ?? t.transfer_account_id) ?? 'outra conta'}`
  return [
    t.installment_total ? `Parcela ${t.installment_number} de ${t.installment_total}` : null,
    name(t.account_id ?? t.card_id),
    t.payment_method && t.type === 'expense' && !t.card_id ? PAYMENT_METHOD_LABELS[t.payment_method] : null,
    t.invoice_month ? `fatura de ${monthLabel(t.invoice_month, 'long').split(' ')[0]}` : null,
  ].filter(Boolean).join(' · ')
}

export default function TransactionRow({ transaction: t, names, money, onOpen }: Props) {
  const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '-' : ''
  return (
    <li>
      <button type="button" className="list-row" onClick={() => onOpen(t)}>
        <span className="row-icon" style={{ background: `${CATEGORY_COLORS[t.category]}22` }} aria-hidden>{CATEGORY_ICONS[t.category]}</span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium break-words">{t.description}</span>
          <span className="block text-xs text-muted mt-0.5">{details(t, names)}</span>
        </span>
        <span className={`text-sm font-bold whitespace-nowrap ${t.type === 'income' ? 'text-positive' : t.type === 'transfer' ? 'text-soft' : ''}`}>
          {sign}{money(t.amount_cents)}
        </span>
      </button>
    </li>
  )
}
