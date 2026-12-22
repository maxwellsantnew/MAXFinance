import { useCallback, useState } from 'react'
import { CircleCheck, HandCoins, PencilLine, Plus, Trash2, TriangleAlert } from 'lucide-react'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { formatDateBR, formatDayMonth, monthLabel, todayLocal } from '@/lib/dates'
import { useDebts, useDeleteDebt, useDeleteTransaction, type DebtView } from '@/lib/queries'
import DebtForm, { DEBT_KIND_LABELS } from './DebtForm'
import DebtPayment, { type PaymentMode } from './DebtPayment'
import { friendlyDate, plural, rateText } from './logic'
import { BigMoney, EmptyState, Facts, Note, SectionHead, useRun, useMoneyText } from './parts'
import PayoffCompare from './PayoffCompare'

interface CardProps {
  debt: DebtView
  onPay: (mode: PaymentMode) => void
  onEdit: () => void
  onDelete: () => void
  onUndo: (paymentId: string) => void
}

function DebtCard({ debt, onPay, onEdit, onDelete, onUndo }: CardProps) {
  const money = useMoneyText()
  const { schedule, next } = debt
  const today = todayLocal()
  const late = debt.overdue_count
  const nextMonth = next ? monthLabel(next.month, 'long').split(' ')[0] : ''
  return (
    <li className="glass rounded-2xl p-5 space-y-4">
      <div className="card-head">
        <div className="min-w-0">
          <h3 className="card-title">{debt.name}</h3>
          <p className="card-lead">{DEBT_KIND_LABELS[debt.kind]}, {debt.monthly_rate_bp > 0 ? `${rateText(debt.monthly_rate_bp)}% de juros ao mês` : 'sem juros'}</p>
        </div>
        <span className="head-actions">
          <button type="button" className="icon-btn" onClick={onEdit} aria-label={`Editar ${debt.name}`}><PencilLine size={16} aria-hidden /></button>
          <button type="button" className="icon-btn" onClick={onDelete} aria-label={`Excluir ${debt.name}`}><Trash2 size={16} aria-hidden /></button>
        </span>
      </div>
      <div>
        <p className="card-lead">Falta pagar</p>
        <BigMoney cents={debt.balance_cents} />
      </div>

      {late > 0 && next && (
        <Note tone="negative" icon={<TriangleAlert size={18} />}>
          <p>{late === 1 ? `Uma parcela venceu ${friendlyDate(next.due_on)}.` : `${late} parcelas atrasadas. A mais antiga venceu ${friendlyDate(next.due_on)}.`}</p>
        </Note>
      )}
      {schedule.never_ends && next ? (
        <Note tone="warning" icon={<TriangleAlert size={18} />}>
          <p>A parcela de {money(debt.payment_cents)} não cobre os juros de {money(next.interest_cents)} por mês, então a dívida só cresce. Tente negociar uma parcela maior, trocar por um empréstimo com juro menor ou pagar um valor extra.</p>
        </Note>
      ) : (
        <Facts items={[
          schedule.ends_on ? { label: 'Acaba em', value: monthLabel(schedule.ends_on, 'long') } : null,
          { label: 'Parcelas que faltam', value: schedule.installments.length },
          { label: 'Juros que ainda vai pagar', value: debt.monthly_rate_bp > 0 ? money(schedule.total_interest_cents) : 'Nenhum' },
          next ? { label: next.due_on < today ? 'Parcela atrasada' : 'Próxima parcela', value: `${money(next.amount_cents)} em ${formatDayMonth(next.due_on)}` } : null,
        ]} />
      )}

      <div className="form-pair">
        <button type="button" className="btn-primary" onClick={() => onPay('installment')}>
          {debt.paid_this_month && late === 0 ? `Adiantar ${nextMonth}` : `Pagar ${nextMonth}`}
        </button>
        <button type="button" className="btn-ghost" onClick={() => onPay('extra')}>Pagar a mais</button>
      </div>
      {debt.paid_this_month && late === 0 && <p className="card-lead flex items-center gap-2"><CircleCheck size={16} className="text-positive" aria-hidden />A parcela deste mês está paga.</p>}

      {debt.payments.length > 0 && (
        <details className="disclosure">
          <summary>Pagamentos feitos: {money(debt.paid_total_cents)}</summary>
          <ul className="rows">
            {debt.payments.map((p) => (
              <li key={p.id}>
                <span className="row-name">{p.debt_month ? `Parcela de ${monthLabel(p.debt_month, 'long')}` : 'Valor extra'}
                  <span className="row-detail">{formatDateBR(p.occurred_on)}{p.debt_interest_cents ? `, ${money(p.debt_interest_cents)} de juros` : ''}</span></span>
                <span className="row-value">{money(p.amount_cents)}</span>
                <button type="button" className="chip" onClick={() => onUndo(p.id)}>Desfazer</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  )
}

type Pending = { kind: 'delete'; debt: DebtView } | { kind: 'undo'; paymentId: string } | null

export default function Debts() {
  const money = useMoneyText()
  const debts = useDebts().data ?? []
  const remove = useDeleteDebt()
  const removePayment = useDeleteTransaction()
  const run = useRun()
  const [form, setForm] = useState<{ open: boolean; editing: DebtView | null }>({ open: false, editing: null })
  const [paying, setPaying] = useState<{ id: string; mode: PaymentMode } | null>(null)
  const [pending, setPending] = useState<Pending>(null)
  const closeForm = useCallback(() => setForm({ open: false, editing: null }), [])
  const closePayment = useCallback(() => setPaying(null), [])
  const closePending = useCallback(() => setPending(null), [])

  const active = debts.filter((d) => !d.archived && d.balance_cents > 0)
  const paid = debts.filter((d) => d.balance_cents === 0)
  const target = debts.find((d) => d.id === paying?.id)
  const total = active.reduce((sum, d) => sum + d.balance_cents, 0)
  const interest = active.reduce((sum, d) => sum + d.schedule.total_interest_cents, 0)

  const confirm = () => {
    if (!pending) return
    setPending(null)
    if (pending.kind === 'delete') void run(() => remove.mutateAsync(pending.debt.id), 'Dívida excluída.')
    else void run(() => removePayment.mutateAsync(pending.paymentId), 'Pagamento desfeito.')
  }

  const add = <button type="button" className="btn-primary head-action" onClick={() => setForm({ open: true, editing: null })}><Plus size={18} aria-hidden />Nova dívida</button>

  return (
    <div className="space-y-4">
      <SectionHead title="Dívidas" action={debts.length > 0 ? add : undefined}>Empréstimos, financiamentos e o que mais tiver parcela. Compras no cartão ficam em Parceladas.</SectionHead>
      {debts.length === 0 && (
        <EmptyState icon={<HandCoins size={26} />} title="Nenhuma dívida cadastrada" action={add}>
          Se você tem um empréstimo ou financiamento, cadastre para ver quando ele acaba e quanto ainda vai pagar de juros.
        </EmptyState>
      )}
      {active.length > 1 && (
        <p className="total-line">No total faltam <strong>{money(total)}</strong>{interest > 0 && <>, e ainda serão <strong>{money(interest)}</strong> de juros</>}.</p>
      )}
      {active.length > 0 && (
        <div className="two-up">
          <ul className="space-y-4">
            {active.map((debt) => (
              <DebtCard key={debt.id} debt={debt} onPay={(mode) => setPaying({ id: debt.id, mode })} onEdit={() => setForm({ open: true, editing: debt })}
                onDelete={() => setPending({ kind: 'delete', debt })} onUndo={(paymentId) => setPending({ kind: 'undo', paymentId })} />
            ))}
          </ul>
          <PayoffCompare />
        </div>
      )}
      {paid.length > 0 && (
        <section className="glass rounded-2xl p-5" aria-labelledby="quitadas">
          <h3 id="quitadas" className="card-title">Quitadas</h3>
          <ul className="rows">
            {paid.map((d) => (
              <li key={d.id}>
                <span className="line-icon text-positive" aria-hidden><CircleCheck size={18} /></span>
                <span className="row-name">{d.name}<span className="row-detail">{d.paid_total_cents > 0 ? `${money(d.paid_total_cents)} pagos pelo app` : 'Nada mais a pagar'}</span></span>
                {d.payments[0] && <button type="button" className="chip" onClick={() => setPending({ kind: 'undo', paymentId: d.payments[0].id })} aria-label={`Desfazer último pagamento de ${d.name}`}>Desfazer</button>}
                <button type="button" className="icon-btn" onClick={() => setPending({ kind: 'delete', debt: d })} aria-label={`Excluir ${d.name}`}><Trash2 size={16} aria-hidden /></button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <DebtForm open={form.open} editing={form.editing} onClose={closeForm} />
      {target && paying && <DebtPayment debt={target} mode={paying.mode} onClose={closePayment} />}
      <ConfirmDialog open={pending !== null} danger onCancel={closePending} onConfirm={confirm}
        title={pending?.kind === 'undo' ? 'Desfazer este pagamento?' : `Excluir ${pending?.kind === 'delete' ? pending.debt.name : ''}?`}
        confirmLabel={pending?.kind === 'undo' ? 'Desfazer pagamento' : 'Excluir dívida'}
        message={pending?.kind === 'undo'
          ? 'O lançamento sai do histórico, o dinheiro volta para a conta e a dívida volta ao valor de antes.'
          : 'A dívida sai dos seus planos. Os pagamentos que você já fez continuam no histórico de gastos.'} />
    </div>
  )
}
