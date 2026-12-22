import { useEffect, useId, useState } from 'react'
import { CalendarClock, Info } from 'lucide-react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import { ACCOUNT_TYPE_LABELS } from '@/lib/categories'
import { currentMonthKey, monthLabel, type MonthKey } from '@/lib/dates'
import { listGoals } from '@/lib/engine/planning'
import { emptyData } from '@/lib/engine/schema'
import { formatCentsForInput } from '@/lib/money'
import { useAccounts, useCreateGoal, useUpdateGoal, type GoalView } from '@/lib/queries'
import { goalCreateSchema, goalUpdateSchema } from '@/lib/validation'
import { goalPace } from './logic'
import { MoneyField, MonthField, Note, toCents, useForm, useMoneyText } from './parts'

const ICONS = ['🎯', '🏖️', '🏠', '🚗', '🎓', '💻', '💍', '👶', '🐶', '🎁', '🩺', '🛟']

interface Props { open: boolean; editing: GoalView | null; onClose: () => void }

export default function GoalForm({ open, editing, onClose }: Props) {
  const ids = useId()
  const money = useMoneyText()
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived)
  const create = useCreateGoal()
  const update = useUpdateGoal()
  const [name, setName] = useState('')
  const [icon, setIcon] = useState(ICONS[0])
  const [target, setTarget] = useState('')
  const [deadline, setDeadline] = useState<MonthKey | ''>('')
  const [monthly, setMonthly] = useState('')
  const [accountId, setAccountId] = useState('')

  const payload = {
    name: name.trim(), icon, target_cents: toCents(target), deadline: deadline || null,
    monthly_cents: monthly.trim() === '' ? 0 : toCents(monthly), account_id: accountId || null,
  }

  const { errors, busy, submit, reset } = useForm({
    schema: editing ? goalUpdateSchema : goalCreateSchema, payload,
    save: editing ? (input) => update.mutateAsync({ id: editing.id, input }) : create.mutateAsync,
    done: editing ? 'Meta atualizada.' : 'Meta criada.',
  })
  const save = async () => { if (await submit()) onClose() }

  useEffect(() => {
    if (!open) return
    reset()
    setName(editing?.name ?? '')
    setIcon(editing?.icon ?? ICONS[0])
    setTarget(editing ? formatCentsForInput(editing.target_cents) : '')
    setDeadline(editing?.deadline ?? '')
    setMonthly(editing && editing.monthly_cents > 0 ? formatCentsForInput(editing.monthly_cents) : '')
    setAccountId(editing?.account_id ?? '')
    // Só ao abrir, para não apagar o que está sendo digitado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id])

  // Mesma conta do motor, com os valores que estão na tela.
  const draft = goalCreateSchema.safeParse({ ...payload, name: 'prévia', account_id: null })
  const preview = draft.success
    ? listGoals({
      ...emptyData(),
      goals: [{ ...draft.data, id: 'previa', deadline: draft.data.deadline ?? null, account_id: null, archived: false, created_at: '' }],
      goal_entries: (editing?.entries ?? []).map((e) => ({ ...e, goal_id: 'previa' })),
    })[0]
    : null
  const pace = preview ? goalPace(preview) : null
  const needed = pace && (pace.kind === 'late' || pace.kind === 'no_plan') ? pace.needed_cents : null
  const chosen = accounts.find((a) => a.id === accountId)
  const reserved = !chosen || chosen.type === 'corrente' || chosen.type === 'carteira'

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Editar meta' : 'Nova meta'}
      footer={<button type="button" className="btn-primary w-full" onClick={save} disabled={busy}>{busy ? 'Salvando…' : editing ? 'Salvar' : 'Criar meta'}</button>}>
      <Field label="Para que é?" htmlFor={`${ids}-name`} error={errors.name}>
        <input id={`${ids}-name`} className="fin-input" maxLength={60} placeholder="Ex.: Viagem, reserva, curso" value={name}
          onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name || undefined} aria-describedby={errors.name ? `${ids}-name-error` : undefined} />
      </Field>
      <div role="group" aria-label="Símbolo">
        <p className="field-label">Símbolo</p>
        <div className="icon-grid">
          {[...new Set([icon, ...ICONS])].slice(0, 12).sort((a, b) => ICONS.indexOf(a) - ICONS.indexOf(b)).map((i) => (
            <button key={i} type="button" className="pick" aria-pressed={icon === i} aria-label={`Símbolo ${i}`} onClick={() => setIcon(i)}>{i}</button>
          ))}
        </div>
      </div>
      <MoneyField id={`${ids}-target`} label="Quanto você quer juntar" value={target} onChange={setTarget} error={errors.target_cents} />
      <MonthField id={`${ids}-deadline`} label="Até quando (opcional)" value={deadline} onChange={setDeadline} from={currentMonthKey()} count={121} empty="Sem prazo" error={errors.deadline} />
      <MoneyField id={`${ids}-monthly`} label="Quanto guardar por mês (opcional)" value={monthly} onChange={setMonthly} error={errors.monthly_cents}
        hint="Esse valor é separado no “Livre até o salário” até você guardar." />
      {preview && pace && (pace.kind === 'on_time' || needed !== null) && (
        <Note tone={pace.kind === 'late' ? 'warning' : 'info'} icon={<CalendarClock size={18} />}>
          {pace.kind === 'on_time' && <p>Nesse ritmo, você chega em <strong>{monthLabel(pace.month, 'long')}</strong>.</p>}
          {pace.kind === 'late' && <p>{pace.month ? `Nesse ritmo, você chega em ${monthLabel(pace.month, 'long')}, depois do prazo.` : 'Nesse ritmo, não chega no prazo.'}</p>}
          {needed !== null && (
            <p>Para chegar no prazo: <strong>{money(needed)} por mês</strong>. <button type="button" className="text-link" onClick={() => setMonthly(formatCentsForInput(needed))}>Usar este valor</button></p>
          )}
        </Note>
      )}
      <Field label="Onde o dinheiro fica guardado" htmlFor={`${ids}-account`} error={errors.account_id}>
        <select id={`${ids}-account`} className="fin-select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Junto com o dinheiro do dia a dia</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({ACCOUNT_TYPE_LABELS[a.type].toLowerCase()})</option>)}
        </select>
      </Field>
      <Note tone="info" icon={<Info size={18} />}>
        <p>{reserved
          ? 'Como fica na conta do dia a dia, o que você guardar é descontado do “Livre até o salário”. Assim você não gasta sem querer.'
          : 'Poupança e investimento já ficam fora do “Livre até o salário”, então nada é descontado duas vezes.'}</p>
      </Note>
    </Modal>
  )
}
