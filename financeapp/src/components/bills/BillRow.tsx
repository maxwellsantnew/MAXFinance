import { Check, CircleAlert, CircleCheck, Clock, PencilLine, RotateCcw, SkipForward, type LucideIcon } from 'lucide-react'
import { CATEGORY_COLORS, CATEGORY_ICONS, type Category } from '@/lib/categories'
import { formatDayMonth, monthLabel, type ISODate, type MonthKey } from '@/lib/dates'
import { billDisplayStatus, type BillDisplayStatus } from '@/lib/recurrence'
import type { BillOccurrence, IncomeOccurrence, RecurringBill, RecurringIncome } from '@/lib/types'

const STATUS: Record<BillDisplayStatus, { text: (day: string) => string; color: string; icon: LucideIcon }> = {
  atrasada: { text: (d) => `Atrasada, venceu em ${d}`, color: 'var(--negative)', icon: CircleAlert },
  vence_hoje: { text: () => 'Vence hoje', color: 'var(--warning)', icon: Clock },
  vence_em_breve: { text: (d) => `Vence em ${d}`, color: 'var(--warning)', icon: Clock },
  pendente: { text: (d) => `Vence em ${d}`, color: 'var(--text-muted)', icon: Clock },
  paga: { text: () => 'Paga', color: 'var(--positive)', icon: CircleCheck },
  pulada: { text: () => 'Fora deste mês', color: 'var(--text-muted)', icon: SkipForward },
}

interface RowProps {
  icon: string
  tint: string
  name: string
  amount: string
  status: { text: string; color: string; icon: LucideIcon }
  settled: boolean
  /** "Pagar" ou "Receber"; `null` quando já está resolvida e só dá para desfazer. */
  action: { label: string; onClick: () => void } | null
  onUndo: () => void
  onEdit: () => void
}

/** Conta ou renda do mês: o que é, quanto, situação e o que dá para fazer. */
function Row({ icon, tint, name, amount, status, settled, action, onUndo, onEdit }: RowProps) {
  const StatusIcon = status.icon
  return (
    <li className="bill-row">
      <div className="flex items-start gap-3">
        <span className="row-icon" style={{ background: `${tint}22` }} aria-hidden>{icon}</span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium break-words">{name}</span>
          <span className="status-tag mt-0.5 whitespace-normal" style={{ color: status.color, fontSize: 12 }}><StatusIcon size={14} aria-hidden /> {status.text}</span>
        </span>
        <span className={`text-sm font-bold whitespace-nowrap ${settled ? 'text-muted' : ''}`}>{amount}</span>
      </div>
      <div className="bill-actions">
        <button type="button" className="link-btn quiet" onClick={onEdit} aria-label={`Editar ${name}`}><PencilLine size={16} aria-hidden /> Editar</button>
        {action
          ? <button type="button" className="btn-soft" onClick={action.onClick} aria-label={`${action.label} ${name}, ${amount}`}><Check size={16} aria-hidden /> {action.label}</button>
          : <button type="button" className="link-btn quiet" onClick={onUndo} aria-label={`Desfazer: ${name} volta a ficar em aberto`}><RotateCcw size={16} aria-hidden /> Desfazer</button>}
      </div>
    </li>
  )
}

/** Conta ou renda cadastrada que ainda não começou: sem isto ela sumiria da tela até o mês certo. */
export function StartsLater({ item, category, money, onEdit }: { item: RecurringBill | RecurringIncome; category: Category; money: (cents: number) => string; onEdit: () => void }) {
  return (
    <li className="bill-row flex items-center gap-3">
      <span className="row-icon" style={{ background: `${CATEGORY_COLORS[category]}22` }} aria-hidden>{CATEGORY_ICONS[category]}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium break-words">{item.name}</span>
        <span className="block text-xs text-muted mt-0.5">{money(item.amount_cents)}, começa em {monthLabel(item.start_month, 'long')}</span>
      </span>
      <button type="button" className="link-btn quiet" onClick={onEdit} aria-label={`Editar ${item.name}`}><PencilLine size={16} aria-hidden /> Editar</button>
    </li>
  )
}

interface BillRowProps {
  bill: BillOccurrence
  month: MonthKey
  today: ISODate
  money: (cents: number) => string
  onPay: () => void
  onUndo: () => void
  onEdit: () => void
}

export function BillRow({ bill: b, month, today, money, onPay, onUndo, onEdit }: BillRowProps) {
  const info = STATUS[billDisplayStatus(b, today)]
  const from = b.month === month ? '' : ` (${monthLabel(b.month, 'long').split(' ')[0]})`
  return (
    <Row icon={CATEGORY_ICONS[b.bill.category]} tint={CATEGORY_COLORS[b.bill.category]} name={b.bill.name} amount={money(b.amount_cents)}
      status={{ ...info, text: info.text(formatDayMonth(b.due_on)) + from }} settled={b.status !== 'pending'}
      action={b.status === 'pending' ? { label: 'Pagar', onClick: onPay } : null} onUndo={onUndo} onEdit={onEdit} />
  )
}

interface IncomeRowProps {
  income: IncomeOccurrence
  today: ISODate
  money: (cents: number) => string
  onReceive: () => void
  onUndo: () => void
  onEdit: () => void
}

export function IncomeRow({ income: i, today, money, onReceive, onUndo, onEdit }: IncomeRowProps) {
  const day = formatDayMonth(i.expected_on)
  const status = i.status === 'received' ? { text: 'Recebida', color: 'var(--positive)', icon: CircleCheck }
    : i.status === 'skipped' ? { text: 'Fora deste mês', color: 'var(--text-muted)', icon: SkipForward }
      : i.expected_on < today ? { text: `Prevista para ${day}. Já caiu?`, color: 'var(--warning)', icon: Clock }
        : { text: `Prevista para ${day}`, color: 'var(--text-muted)', icon: Clock }
  return (
    <Row icon={CATEGORY_ICONS.receita} tint={CATEGORY_COLORS.receita} name={i.income.name} amount={money(i.amount_cents)} status={status}
      settled={i.status !== 'pending'} action={i.status === 'pending' ? { label: 'Receber', onClick: onReceive } : null} onUndo={onUndo} onEdit={onEdit} />
  )
}
