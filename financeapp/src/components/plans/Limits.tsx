import { useCallback, useEffect, useId, useState } from 'react'
import { CircleAlert, Gauge, PencilLine, Plus, Trash2, TriangleAlert } from 'lucide-react'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import { CATEGORY_ICONS, EXPENSE_CATEGORIES, type Category } from '@/lib/categories'
import { addMonths, currentMonthKey, monthLabel } from '@/lib/dates'
import { formatCentsForInput } from '@/lib/money'
import { useAnalytics, useLimits, useSetLimit, type LimitUsage } from '@/lib/queries'
import { limitSchema } from '@/lib/validation'
import { capitalize, limitStatus } from './logic'
import { EmptyState, Meter, MoneyField, SectionHead, toCents, useRun, useForm, useMoneyText } from './parts'

function LimitForm({ open, editing, taken, onClose }: { open: boolean; editing: LimitUsage | null; taken: string[]; onClose: () => void }) {
  const ids = useId()
  const money = useMoneyText()
  const save = useSetLimit()
  const free = EXPENSE_CATEGORIES.filter((c) => !taken.includes(c))
  const [category, setCategory] = useState<string>('')
  const [amount, setAmount] = useState('')
  const last = addMonths(currentMonthKey(), -1)
  const spent = useAnalytics(last).data?.byCategory.find((c) => c.key === category)?.cents ?? 0

  const { errors, busy, submit, reset } = useForm({ schema: limitSchema, payload: { category, amount_cents: toCents(amount) }, save: save.mutateAsync, done: 'Limite salvo.' })

  useEffect(() => {
    if (!open) return
    reset()
    setCategory(editing?.category ?? free[0] ?? '')
    setAmount(editing ? formatCentsForInput(editing.amount_cents) : '')
    // Só ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.category])


  return (
    <Modal open={open} onClose={onClose} title={editing ? `Limite de ${editing.category}` : 'Novo limite'}
      footer={<button type="button" className="btn-primary w-full" onClick={async () => { if (await submit()) onClose() }} disabled={busy}>{busy ? 'Salvando…' : 'Salvar limite'}</button>}>
      {!editing && (
        <Field label="Categoria" htmlFor={`${ids}-c`} error={errors.category}>
          <select id={`${ids}-c`} className="fin-select" value={category} onChange={(e) => setCategory(e.target.value)}>
            {free.map((c) => <option key={c} value={c}>{CATEGORY_ICONS[c]} {capitalize(c)}</option>)}
          </select>
        </Field>
      )}
      <MoneyField id={`${ids}-v`} label="Quanto você quer gastar por mês, no máximo" value={amount} onChange={setAmount} error={errors.amount_cents} />
      <p className="field-hint">
        {spent > 0 ? `Em ${monthLabel(last, 'long')} foram ${money(spent)} em ${category}. ` : ''}
        O app avisa quando passar de 80% e de 100%. Nada é bloqueado.
      </p>
    </Modal>
  )
}

function LimitCard({ limit, onEdit, onRemove }: { limit: LimitUsage; onEdit: () => void; onRemove: () => void }) {
  const money = useMoneyText()
  const status = limitStatus(limit, money)
  const Icon = status.tone === 'negative' ? CircleAlert : TriangleAlert
  return (
    <li className="glass rounded-2xl p-5 space-y-3">
      <div className="card-head">
        <h3 className="card-title"><span aria-hidden>{CATEGORY_ICONS[limit.category as Category]}</span> {capitalize(limit.category)}</h3>
        <span className="head-actions">
          <button type="button" className="icon-btn" onClick={onEdit} aria-label={`Mudar limite de ${limit.category}`}><PencilLine size={16} aria-hidden /></button>
          <button type="button" className="icon-btn" onClick={onRemove} aria-label={`Tirar limite de ${limit.category}`}><Trash2 size={16} aria-hidden /></button>
        </span>
      </div>
      <Meter percent={limit.percent} tone={status.tone} label={`Uso do limite de ${limit.category}`} />
      <p className={`limit-status ${status.tone === 'accent' ? '' : `text-${status.tone}`}`}>
        {status.tone !== 'accent' && <Icon size={16} aria-hidden />}{status.text}
      </p>
      <p className="card-lead">{money(limit.spent_cents)} de {money(limit.amount_cents)} ({limit.percent}%)</p>
    </li>
  )
}

export default function Limits() {
  const month = currentMonthKey()
  const limits = useLimits(month).data ?? []
  const save = useSetLimit()
  const run = useRun()
  const [form, setForm] = useState<{ open: boolean; editing: LimitUsage | null }>({ open: false, editing: null })
  const [removing, setRemoving] = useState<LimitUsage | null>(null)
  const closeForm = useCallback(() => setForm({ open: false, editing: null }), [])
  const closeRemoving = useCallback(() => setRemoving(null), [])

  const confirm = () => {
    if (!removing) return
    setRemoving(null)
    void run(() => save.mutateAsync({ category: removing.category, amount_cents: null }), 'Limite retirado.')
  }

  const add = limits.length < EXPENSE_CATEGORIES.length
    ? <button type="button" className="btn-primary head-action" onClick={() => setForm({ open: true, editing: null })}><Plus size={18} aria-hidden />Novo limite</button>
    : undefined

  return (
    <div className="space-y-4">
      <SectionHead title="Limites por categoria" action={limits.length > 0 ? add : undefined}>
        Um lembrete seu para você. Conta os gastos de {monthLabel(month, 'long')}, inclusive no cartão.
      </SectionHead>
      {limits.length === 0 && (
        <EmptyState icon={<Gauge size={26} />} title="Nenhum limite definido" action={add}>
          Escolha uma categoria e um valor por mês. O app mostra quanto ainda resta e avisa quando estiver perto.
        </EmptyState>
      )}
      <ul className="cards-grid">
        {limits.map((l) => <LimitCard key={l.category} limit={l} onEdit={() => setForm({ open: true, editing: l })} onRemove={() => setRemoving(l)} />)}
      </ul>
      <LimitForm open={form.open} editing={form.editing} taken={limits.map((l) => l.category)} onClose={closeForm} />
      <ConfirmDialog open={removing !== null} danger title={`Tirar o limite de ${removing?.category ?? ''}?`} confirmLabel="Tirar limite"
        message="Os gastos continuam no histórico. Só o limite e os avisos dessa categoria saem." onCancel={closeRemoving} onConfirm={confirm} />
    </div>
  )
}
