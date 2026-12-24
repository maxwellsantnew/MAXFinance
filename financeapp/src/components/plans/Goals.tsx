import { useCallback, useState } from 'react'
import { CircleCheck, Info, PencilLine, Plus, Target, Trash2 } from 'lucide-react'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { formatDateBR, monthLabel } from '@/lib/dates'
import { useAccounts, useDeleteGoal, useDeleteGoalEntry, useGoals, type GoalView } from '@/lib/queries'
import GoalEntry, { type EntryMode } from './GoalEntry'
import GoalForm from './GoalForm'
import { goalPace, plural } from './logic'
import { BigMoney, EmptyState, Meter, Note, SectionHead, useRun, useMoneyText } from './parts'

function PaceText({ goal }: { goal: GoalView }) {
  const money = useMoneyText()
  const pace = goalPace(goal)
  if (pace.kind === 'done') return <p className="card-lead flex items-center gap-2"><CircleCheck size={16} className="text-positive" aria-hidden />Você chegou lá.</p>
  if (pace.kind === 'on_time') return <p className="card-lead">Guardando {money(goal.monthly_cents)} por mês, você chega em <strong>{monthLabel(pace.month, 'long')}</strong>{goal.deadline ? ', dentro do prazo' : ''}.</p>
  if (pace.kind === 'late') {
    return <p className="card-lead">{pace.month ? `No ritmo de agora, chega em ${monthLabel(pace.month, 'long')}.` : 'No ritmo de agora, não chega no prazo.'} Para {monthLabel(goal.deadline ?? '', 'long')}, seriam <strong>{money(pace.needed_cents)} por mês</strong>.</p>
  }
  return pace.needed_cents !== null
    ? <p className="card-lead">Para chegar em {monthLabel(goal.deadline ?? '', 'long')}, guarde <strong>{money(pace.needed_cents)} por mês</strong>.</p>
    : <p className="card-lead">Defina quanto guardar por mês para ver quando você chega lá.</p>
}

interface CardProps {
  goal: GoalView
  account: string | null
  onEntry: (mode: EntryMode) => void
  onEdit: () => void
  onDelete: () => void
  onDeleteEntry: (id: string) => void
}

function GoalCard({ goal, account, onEntry, onEdit, onDelete, onDeleteEntry }: CardProps) {
  const money = useMoneyText()
  return (
    <li className="glass rounded-2xl p-5 space-y-4">
      <div className="card-head">
        <div className="flex items-center gap-3 min-w-0">
          <span className="goal-icon" aria-hidden>{goal.icon}</span>
          <div className="min-w-0">
            <h3 className="card-title">{goal.name}</h3>
            <p className="card-lead">{account ? `Guardado em ${account}` : 'Junto com o dinheiro do dia a dia'}</p>
          </div>
        </div>
        <span className="head-actions">
          <button type="button" className="icon-btn" onClick={onEdit} aria-label={`Editar ${goal.name}`}><PencilLine size={16} aria-hidden /></button>
          <button type="button" className="icon-btn" onClick={onDelete} aria-label={`Excluir ${goal.name}`}><Trash2 size={16} aria-hidden /></button>
        </span>
      </div>
      <div>
        <BigMoney cents={goal.saved_cents} />
        <p className="card-lead">guardados de {money(goal.target_cents)}</p>
      </div>
      <div>
        <Meter percent={goal.percent} tone={goal.missing_cents === 0 ? 'positive' : 'accent'} label={`Meta ${goal.name}`} />
        <p className="meter-text">{goal.percent}%{goal.missing_cents > 0 ? `, faltam ${money(goal.missing_cents)}` : ''}</p>
      </div>
      <PaceText goal={goal} />
      {goal.reserved_cents > 0 && (
        <Note tone="info" icon={<Info size={18} />}><p>{money(goal.reserved_cents)} estão na conta do dia a dia e já foram descontados do “Livre até o salário”.</p></Note>
      )}
      <div className="form-pair">
        <button type="button" className="btn-primary" onClick={() => onEntry('save')}>Guardar</button>
        <button type="button" className="btn-ghost" onClick={() => onEntry('take')} disabled={goal.saved_cents === 0}>Retirar</button>
      </div>
      {goal.entries.length > 0 && (
        <details className="disclosure">
          <summary>Histórico: {plural(goal.entries.length, 'registro', 'registros')}</summary>
          <ul className="rows">
            {goal.entries.map((e) => (
              <li key={e.id}>
                <span className="row-name">{e.amount_cents > 0 ? 'Guardou' : 'Retirou'}<span className="row-detail">{formatDateBR(e.occurred_on)}</span></span>
                <span className="row-value">{money(Math.abs(e.amount_cents))}</span>
                <button type="button" className="icon-btn" onClick={() => onDeleteEntry(e.id)} aria-label={`Apagar registro de ${formatDateBR(e.occurred_on)}`}><Trash2 size={16} aria-hidden /></button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  )
}

type Pending = { kind: 'goal'; id: string; name: string } | { kind: 'entry'; id: string } | null

export default function Goals() {
  const goals = (useGoals().data ?? []).filter((g) => !g.archived)
  const accounts = useAccounts().data ?? []
  const remove = useDeleteGoal()
  const removeEntry = useDeleteGoalEntry()
  const run = useRun()
  const [form, setForm] = useState<{ open: boolean; editing: GoalView | null }>({ open: false, editing: null })
  const [entry, setEntry] = useState<{ id: string; mode: EntryMode } | null>(null)
  const [pending, setPending] = useState<Pending>(null)
  const closeForm = useCallback(() => setForm({ open: false, editing: null }), [])
  const closeEntry = useCallback(() => setEntry(null), [])
  const closePending = useCallback(() => setPending(null), [])
  const target = goals.find((g) => g.id === entry?.id)

  const confirm = () => {
    if (!pending) return
    setPending(null)
    if (pending.kind === 'goal') void run(() => remove.mutateAsync(pending.id), 'Meta excluída.')
    else void run(() => removeEntry.mutateAsync(pending.id), 'Registro apagado.')
  }

  const add = <button type="button" className="btn-primary head-action" onClick={() => setForm({ open: true, editing: null })}><Plus size={18} aria-hidden />Nova meta</button>

  return (
    <div className="space-y-4">
      <SectionHead title="Metas" action={goals.length > 0 ? add : undefined}>Junte dinheiro para algo que importa. O que está guardado não aparece como livre para gastar.</SectionHead>
      {goals.length === 0 && (
        <EmptyState icon={<Target size={26} />} title="Qual é o próximo plano?" action={add}>
          Uma viagem, um curso ou uma reserva para emergências. Diga o valor e o app mostra quanto guardar por mês.
        </EmptyState>
      )}
      <ul className="cards-grid">
        {goals.map((goal) => (
          <GoalCard key={goal.id} goal={goal} account={accounts.find((a) => a.id === goal.account_id)?.name ?? null}
            onEntry={(mode) => setEntry({ id: goal.id, mode })} onEdit={() => setForm({ open: true, editing: goal })}
            onDelete={() => setPending({ kind: 'goal', id: goal.id, name: goal.name })} onDeleteEntry={(id) => setPending({ kind: 'entry', id })} />
        ))}
      </ul>
      <GoalForm open={form.open} editing={form.editing} onClose={closeForm} />
      {target && entry && <GoalEntry goal={target} mode={entry.mode} onClose={closeEntry} />}
      <ConfirmDialog open={pending !== null} danger onCancel={closePending} onConfirm={confirm}
        title={pending?.kind === 'entry' ? 'Apagar este registro?' : `Excluir ${pending?.kind === 'goal' ? pending.name : ''}?`}
        confirmLabel={pending?.kind === 'entry' ? 'Apagar registro' : 'Excluir meta'}
        message={pending?.kind === 'entry'
          ? 'O valor sai do total da meta. Se houve transferência entre contas, ela continua em Gastos.'
          : 'A meta e o histórico dela são apagados. O dinheiro nas suas contas não muda.'} />
    </div>
  )
}
