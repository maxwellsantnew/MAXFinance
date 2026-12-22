import Link from 'next/link'
import { useCallback, useEffect, useId, useState } from 'react'
import { CircleCheck, Layers, PencilLine, Trash2 } from 'lucide-react'
import { aboutEach } from '@/components/transactions/installments'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import { CATEGORY_ICONS } from '@/lib/categories'
import { monthLabel } from '@/lib/dates'
import { useCards, useDeleteInstallments, useInstallmentGroups, useUpdateInstallments, type InstallmentGroup } from '@/lib/queries'
import { installmentUpdateSchema } from '@/lib/validation'
import { futureInstallments, plural } from './logic'
import { BigMoney, CategoryPicker, EmptyState, Meter, SectionHead, useRun, useForm, useMoneyText } from './parts'

function EditGroup({ group, onClose }: { group: InstallmentGroup; onClose: () => void }) {
  const id = useId()
  const update = useUpdateInstallments()
  const [description, setDescription] = useState(group.description)
  const [category, setCategory] = useState<string>(group.category)
  const { errors, busy, submit } = useForm({
    schema: installmentUpdateSchema, payload: { description: description.trim(), category },
    save: (input) => update.mutateAsync({ id: group.group, input }), done: 'Compra atualizada.',
  })
  const save = async () => { if (await submit()) onClose() }
  return (
    <Modal open onClose={onClose} title="Editar compra parcelada"
      footer={<button type="button" className="btn-primary w-full" onClick={save} disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>}>
      <Field label="Nome da compra" htmlFor={id} error={errors.description} hint="Muda em todas as parcelas de uma vez.">
        <input id={id} className="fin-input" maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)}
          aria-invalid={!!errors.description || undefined} aria-describedby={errors.description ? `${id}-error` : undefined} />
      </Field>
      <CategoryPicker value={category} onChange={setCategory} error={errors.category} />
    </Modal>
  )
}

/** Apagar tem dois sentidos diferentes: a compra foi cancelada, ou as próximas foram antecipadas. */
function DeleteGroup({ group, future, onClose, onDelete }: { group: InstallmentGroup; future: number; onClose: () => void; onDelete: (scope: 'all' | 'future') => void }) {
  const [scope, setScope] = useState<'all' | 'future' | null>(null)
  const all = group.rows.length
  const back = useCallback(() => setScope(null), [])
  useEffect(() => setScope(null), [group.group])
  if (scope) {
    const count = scope === 'all' ? all : future
    return (
      <ConfirmDialog open danger title={`Apagar ${plural(count, 'parcela', 'parcelas')}?`} confirmLabel={`Apagar ${plural(count, 'parcela', 'parcelas')}`}
        message={scope === 'all'
          ? `${count === 1 ? 'A parcela' : `As ${count} parcelas`} de ${group.description} ${count === 1 ? 'sai' : 'saem'} das faturas, inclusive das que já passaram. Não dá para desfazer.`
          : `${count === 1 ? 'A última parcela' : `As ${count} próximas parcelas`} de ${group.description} ${count === 1 ? 'sai' : 'saem'} das faturas que ainda não abriram. As anteriores continuam. Não dá para desfazer.`}
        onCancel={back} onConfirm={() => onDelete(scope)} />
    )
  }
  return (
    <Modal open onClose={onClose} title={`Apagar ${group.description}`}>
      <p className="text-sm text-soft">O que aconteceu com essa compra?</p>
      {future > 0 && (
        <button type="button" className="big-choice" onClick={() => setScope('future')}>
          <strong>Antecipei ou cancelei o que falta</strong>
          <span>Apaga só {future === 1 ? 'a próxima parcela' : `as ${future} próximas parcelas`}. A fatura aberta e as antigas não mudam.</span>
        </button>
      )}
      <button type="button" className="big-choice" onClick={() => setScope('all')}>
        <strong>Cancelei a compra ou lancei errado</strong>
        <span>Apaga {all === 1 ? 'a única parcela registrada' : `todas as ${all} parcelas registradas`}.</span>
      </button>
    </Modal>
  )
}

export default function Installments() {
  const money = useMoneyText()
  const groups = useInstallmentGroups().data ?? []
  const cards = useCards().data ?? []
  const remove = useDeleteInstallments()
  const run = useRun()
  const [editing, setEditing] = useState<InstallmentGroup | null>(null)
  const [deleting, setDeleting] = useState<InstallmentGroup | null>(null)
  const closeEdit = useCallback(() => setEditing(null), [])
  const closeDelete = useCallback(() => setDeleting(null), [])
  const active = groups.filter((g) => g.left_count > 0)
  const done = groups.filter((g) => g.left_count === 0)
  const cardOf = (g: InstallmentGroup) => cards.find((c) => c.id === g.card_id)
  const total = active.reduce((sum, g) => sum + g.left_cents, 0)

  const actions = (g: InstallmentGroup) => (
    <span className="head-actions">
      <button type="button" className="icon-btn" onClick={() => setEditing(g)} aria-label={`Editar ${g.description}`}><PencilLine size={16} aria-hidden /></button>
      <button type="button" className="icon-btn" onClick={() => setDeleting(g)} aria-label={`Apagar ${g.description}`}><Trash2 size={16} aria-hidden /></button>
    </span>
  )

  return (
    <div className="space-y-4">
      <SectionHead title="Compras parceladas">O que você parcelou no cartão e quanto ainda falta pagar.</SectionHead>
      {groups.length === 0 && (
        <EmptyState icon={<Layers size={26} />} title="Nenhuma compra parcelada"
          action={<Link href="/planos#comprar" className="btn-ghost btn-link">Simular uma compra</Link>}>
          Quando você registrar uma compra em mais de uma vez no cartão, ela aparece aqui com o número de parcelas que faltam.
        </EmptyState>
      )}
      {active.length > 1 && <p className="total-line">Juntas, faltam <strong>{money(total)}</strong>.</p>}
      <ul className="cards-grid">
        {active.map((g) => {
          const paid = g.total - g.left_count
          return (
            <li key={g.group} className="glass rounded-2xl p-5 space-y-4">
              <div className="card-head">
                <div className="min-w-0">
                  <h3 className="card-title"><span aria-hidden>{CATEGORY_ICONS[g.category]}</span> {g.description}</h3>
                  <p className="card-lead">{cardOf(g)?.name ?? 'Cartão'}</p>
                </div>
                {actions(g)}
              </div>
              <div>
                <BigMoney cents={g.left_cents} />
                <p className="card-lead">{g.left_count === 1 ? 'na última parcela' : `em ${g.left_count} parcelas de ${aboutEach(g.left_cents, g.left_count, money)}`}</p>
              </div>
              <div>
                <Meter percent={(paid / g.total) * 100} label={`Parcelas que já foram de ${g.description}`} />
                <p className="meter-text">{paid} de {g.total} já foram. A última é em {monthLabel(g.last_month, 'long')}.</p>
              </div>
            </li>
          )
        })}
      </ul>
      {done.length > 0 && (
        <details className="glass rounded-2xl p-5 disclosure">
          <summary>{plural(done.length, 'compra terminada', 'compras terminadas')}</summary>
          <ul className="rows">
            {done.map((g) => (
              <li key={g.group}>
                <span className="line-icon text-positive" aria-hidden><CircleCheck size={18} /></span>
                <span className="row-name">{g.description}<span className="row-detail">{g.total} parcelas, até {monthLabel(g.last_month, 'long')}</span></span>
                {actions(g)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {editing && <EditGroup group={editing} onClose={closeEdit} />}
      {deleting && (
        <DeleteGroup group={deleting} future={futureInstallments(deleting, cardOf(deleting))} onClose={closeDelete}
          onDelete={(scope) => { const { group } = deleting; setDeleting(null); void run(() => remove.mutateAsync({ group, scope }), 'Parcelas apagadas.') }} />
      )}
    </div>
  )
}
