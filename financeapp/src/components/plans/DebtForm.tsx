import { useEffect, useId, useState } from 'react'
import { CalendarClock, TriangleAlert } from 'lucide-react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import { addMonths, currentMonthKey, dateInMonth, monthLabel, todayLocal, type MonthKey } from '@/lib/dates'
import { debtSchedule, monthlyInterest } from '@/lib/engine/planning'
import { DEBT_KINDS, type DebtKind } from '@/lib/engine/schema'
import { formatCentsForInput } from '@/lib/money'
import { useAccounts, useCreateDebt, useUpdateDebt, type DebtView } from '@/lib/queries'
import { debtCreateSchema, debtUpdateSchema } from '@/lib/validation'
import { isRoundedRate, parseRate, plural, rateText } from './logic'
import { MoneyField, MonthField, Note, toCents, useForm, useMoneyText } from './parts'

export const DEBT_KIND_LABELS: Record<DebtKind, string> = {
  emprestimo: 'Empréstimo',
  financiamento: 'Financiamento',
  cartao: 'Cartão atrasado',
  crediario: 'Carnê ou crediário',
  pessoa: 'Dinheiro de alguém',
  outros: 'Outra dívida',
}

interface Props { open: boolean; editing: DebtView | null; onClose: () => void }

export default function DebtForm({ open, editing, onClose }: Props) {
  const ids = useId()
  const id = (n: string) => `${ids}-${n}`
  const money = useMoneyText()
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived)
  const create = useCreateDebt()
  const update = useUpdateDebt()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<DebtKind>('emprestimo')
  const [balance, setBalance] = useState('')
  const [rate, setRate] = useState('')
  const [payment, setPayment] = useState('')
  const [day, setDay] = useState('10')
  /** Vazio = o próximo mês em que esse dia ainda não passou. */
  const [chosenStart, setChosenStart] = useState<MonthKey | ''>('')
  const [accountId, setAccountId] = useState('')

  const bp = parseRate(rate)
  const month = currentMonthKey()
  const due = Number(day) >= 1 && Number(day) <= 31 ? Number(day) : null
  const start = chosenStart || (due && dateInMonth(month, due) < todayLocal() ? addMonths(month, 1) : month)
  const payload = {
    name: name.trim(), kind, balance_cents: toCents(balance), monthly_rate_bp: bp ?? Number.NaN, payment_cents: toCents(payment),
    due_day: day.trim() === '' ? Number.NaN : Number(day), account_id: accountId || null, start_month: start,
  }

  const { errors, busy, submit, reset } = useForm({
    schema: editing ? debtUpdateSchema : debtCreateSchema, payload,
    save: editing ? (input) => update.mutateAsync({ id: editing.id, input }) : create.mutateAsync,
    done: editing ? 'Dívida atualizada.' : 'Dívida cadastrada.',
  })
  const save = async () => { if (await submit()) onClose() }

  useEffect(() => {
    if (!open) return
    reset()
    setName(editing?.name ?? '')
    setKind(editing?.kind ?? 'emprestimo')
    setBalance(editing ? formatCentsForInput(editing.balance_cents) : '')
    setRate(editing ? rateText(editing.monthly_rate_bp) : '')
    setPayment(editing ? formatCentsForInput(editing.payment_cents) : '')
    setDay(String(editing?.due_day ?? 10))
    setChosenStart(editing?.start_month ?? '')
    setAccountId(editing?.account_id ?? '')
    // Só ao abrir: um pagamento gravado em outro lugar não pode apagar o que está sendo digitado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id])

  // Prévia ao vivo: a pessoa vê quando acaba antes de salvar.
  const draft = debtCreateSchema.safeParse({ ...payload, name: 'prévia' })
  const preview = draft.success
    ? debtSchedule({ ...draft.data, id: 'previa', account_id: null, archived: false, created_at: '' })
    : null
  const interest = draft.success ? monthlyInterest(draft.data.balance_cents, draft.data.monthly_rate_bp) : 0

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Editar dívida' : 'Nova dívida'}
      footer={<button type="button" className="btn-primary w-full" onClick={save} disabled={busy}>{busy ? 'Salvando…' : editing ? 'Salvar' : 'Cadastrar dívida'}</button>}>
      <Field label="Nome" htmlFor={id('name')} error={errors.name}>
        <input id={id('name')} className="fin-input" maxLength={60} placeholder="Ex.: Empréstimo do banco" value={name}
          onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name || undefined} aria-describedby={errors.name ? `${id('name')}-error` : undefined} />
      </Field>
      <Field label="Tipo" htmlFor={id('kind')} error={errors.kind}>
        <select id={id('kind')} className="fin-select" value={kind} onChange={(e) => setKind(e.target.value as DebtKind)}>
          {DEBT_KINDS.map((k) => <option key={k} value={k}>{DEBT_KIND_LABELS[k]}</option>)}
        </select>
      </Field>
      <MoneyField id={id('balance')} label="Quanto falta pagar hoje" value={balance} onChange={setBalance} error={errors.balance_cents}
        hint="O valor para quitar hoje. Costuma aparecer no app do banco como saldo devedor." />
      <div className="form-pair">
        <MoneyField id={id('payment')} label="Parcela por mês" value={payment} onChange={setPayment} error={errors.payment_cents} />
        <Field label="Juros ao mês" htmlFor={id('rate')} error={errors.monthly_rate_bp} hint={bp !== null && isRoundedRate(rate) ? `Vai contar como ${rateText(bp)}%.` : 'Sem juros? Deixe em branco.'}>
          <div className="money-input money-input-after">
            <input id={id('rate')} className="fin-input" inputMode="decimal" autoComplete="off" placeholder="0" value={rate}
              onChange={(e) => setRate(e.target.value.replace(/[^0-9,.]/g, ''))} aria-invalid={!!errors.monthly_rate_bp || undefined} aria-describedby={errors.monthly_rate_bp ? `${id('rate')}-error` : undefined} />
            <span aria-hidden>%</span>
          </div>
        </Field>
      </div>
      <div className="form-pair">
        <Field label="Dia do vencimento" htmlFor={id('day')} error={errors.due_day}>
          <input id={id('day')} className="fin-input" type="number" inputMode="numeric" min={1} max={31} value={day}
            onChange={(e) => setDay(e.target.value)} aria-invalid={!!errors.due_day || undefined} aria-describedby={errors.due_day ? `${id('day')}-error` : undefined} />
        </Field>
        <MonthField id={id('start')} label={editing ? 'Primeira parcela' : 'Próxima parcela'} value={start} onChange={setChosenStart} short from={addMonths(month, editing ? -12 : -1)} count={editing ? 25 : 14}
          error={errors.start_month} hint={!editing && due && dateInMonth(start, due) < todayLocal() ? 'Essa data já passou: a parcela entra como atrasada.' : undefined} />
      </div>
      <Field label="Conta que paga (opcional)" htmlFor={id('account')} error={errors.account_id}>
        <select id={id('account')} className="fin-select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Escolher na hora</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
      {preview && (preview.never_ends ? (
        <Note tone="warning" icon={<TriangleAlert size={18} />}>
          <p>Com essa parcela a dívida não acaba: só de juros são {money(interest)} por mês. Confira os valores ou tente negociar uma parcela maior.</p>
        </Note>
      ) : preview.ends_on && (
        <Note tone="info" icon={<CalendarClock size={18} />}>
          <p>Acaba em <strong>{monthLabel(preview.ends_on, 'long')}</strong>, em {plural(preview.installments.length, 'parcela', 'parcelas')}{preview.total_interest_cents > 0 ? `, com ${money(preview.total_interest_cents)} de juros` : ', sem juros'}.</p>
        </Note>
      ))}
    </Modal>
  )
}
