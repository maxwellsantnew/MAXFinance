import { useEffect, useId, useState } from 'react'
import RadioGroup from '@/components/settings/RadioGroup'
import CategoryPicker from '@/components/transactions/CategoryPicker'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { AppError, errorMessage } from '@/lib/errors'
import { BILL_CATEGORIES, EXPENSE_CATEGORIES } from '@/lib/categories'
import { monthLabel, type MonthKey } from '@/lib/dates'
import { dayHasCome, firstMonthOf } from '@/lib/engine/ledger'
import { formatCentsForInput, parseBRL } from '@/lib/money'
import {
  useAccounts, useCreateBill, useCreateIncome, useDeleteBill, useDeleteIncome, useEndRecurring, useEndsFrom, useToday, useUpdateBill, useUpdateIncome,
} from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { RecurringBill, RecurringIncome } from '@/lib/types'
import { recurringBillCreateSchema, recurringIncomeCreateSchema } from '@/lib/validation'

const CATEGORIES = [...new Set([...BILL_CATEGORIES, ...EXPENSE_CATEGORIES])]
const DONE_TEXT = {
  bill: { question: 'Já pagou a deste mês?', yes: 'Já paguei', no: 'Ainda não' },
  income: { question: 'O deste mês já caiu?', yes: 'Já caiu', no: 'Ainda não' },
}

type Props = {
  open: boolean
  onClose: () => void
  month: MonthKey
} & ({ kind: 'bill'; editing?: RecurringBill | null } | { kind: 'income'; editing?: RecurringIncome | null })

/** Cadastro e edição de conta fixa (aluguel, internet…) ou renda fixa (salário…). */
export default function RecurringForm(props: Props) {
  const { open, onClose, month, kind } = props
  const editing = props.editing ?? null
  const ids = useId()
  const id = (n: string) => `${ids}-${n}`
  const accounts = useAccounts()
  const toast = useUI((s) => s.toast)
  const actions = {
    bill: { create: useCreateBill(), update: useUpdateBill(), remove: useDeleteBill() },
    income: { create: useCreateIncome(), update: useUpdateIncome(), remove: useDeleteIncome() },
  }
  const { create, update, remove } = actions[kind]
  const end = useEndRecurring()
  /** De que mês em diante vale uma mudança. A que só começa depois muda desde o começo dela. */
  const from = editing && editing.start_month > month ? editing.start_month : month
  const endsFrom = useEndsFrom(editing?.id, from).data ?? from
  const today = useToday()

  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [day, setDay] = useState('10')
  const [category, setCategory] = useState<string>('moradia')
  const [accountId, setAccountId] = useState('')
  /** Só vale quando o dia já chegou: o deste mês já está resolvido? */
  const [done, setDone] = useState<'yes' | 'no'>('yes')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirm, setConfirm] = useState<'end' | 'delete' | null>(null)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setName(editing?.name ?? '')
    setAmount(editing ? formatCentsForInput(editing.amount_cents) : '')
    setDay(String(editing ? ('due_day' in editing ? editing.due_day : editing.day) : kind === 'bill' ? 10 : 5))
    setCategory(editing?.category ?? (kind === 'bill' ? 'moradia' : 'receita'))
    setAccountId(editing?.account_id ?? '')
    // Sem resposta, vale o lado seguro: não contar o salário duas vezes nem esquecer uma conta.
    setDone(kind === 'income' ? 'yes' : 'no')
  }, [open, editing, kind])

  const viewingNow = month <= today.slice(0, 7)
  const asksDone = !editing && viewingNow && day.trim() !== '' && dayHasCome(Number(day), today)
  const start = editing ? editing.start_month : firstMonthOf(month, Number(day), asksDone && done === 'yes', today)

  const submit = async () => {
    const cents = parseBRL(amount)
    const dayNum = Number(day)
    const common = {
      name: name.trim(),
      amount_cents: cents ?? Number.NaN,
      account_id: accountId || null,
    }
    const body: Record<string, unknown> =
      kind === 'bill' ? { ...common, due_day: dayNum, category } : { ...common, day: dayNum }

    const schema = kind === 'bill' ? recurringBillCreateSchema : recurringIncomeCreateSchema
    const check = schema.safeParse({ ...body, start_month: start })
    if (!check.success) {
      const next: Record<string, string> = {}
      for (const i of check.error.issues) next[String(i.path[0])] ??= i.message
      if (cents === null) next.amount_cents = 'Informe um valor válido, por exemplo 1.234,56'
      setErrors(next)
      return
    }
    try {
      if (editing) await update.mutateAsync({ id: editing.id, input: body, from })
      else await create.mutateAsync({ ...body, start_month: start })
      toast(editing
        ? `Mudança salva a partir de ${monthLabel(from, 'long')}.`
        : `${kind === 'bill' ? 'Conta' : 'Renda'} fixa cadastrada. Aparece todo mês${start === month ? '' : `, a partir de ${monthLabel(start, 'long')}`}.`)
      onClose()
    } catch (e) {
      if (e instanceof AppError && e.fields) setErrors(e.fields)
      toast(errorMessage(e), 'error')
    }
  }

  const endHere = async () => {
    if (!editing) return
    setConfirm(null)
    try {
      const gone = await end.mutateAsync({ id: editing.id, month: from })
      toast(`Encerrada. Não aparece mais a partir de ${monthLabel(gone, 'long')}.`)
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const deleteAll = async () => {
    if (!editing) return
    setConfirm(null)
    try {
      await remove.mutateAsync(editing.id)
      toast('Excluída. O que já foi registrado continua em Gastos.')
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const label = kind === 'bill' ? 'conta fixa' : 'renda fixa'
  const busy = create.isPending || update.isPending || remove.isPending || end.isPending

  return (
    <>
      <Modal
        open={open && !confirm}
        onClose={onClose}
        title={editing ? `Editar ${label}` : kind === 'bill' ? 'Nova conta fixa' : 'Nova renda fixa'}
        footer={
          <div className="space-y-2">
            <button type="button" className="btn-primary w-full" onClick={submit} disabled={busy}>
              {busy ? 'Salvando…' : editing ? 'Salvar alterações' : `Cadastrar ${label}`}
            </button>
            {editing && (
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="btn-ghost" onClick={() => setConfirm('end')}>Encerrar</button>
                <button type="button" className="btn-ghost is-danger" onClick={() => setConfirm('delete')}>Excluir</button>
              </div>
            )}
          </div>
        }
      >
        <Field label="Nome" htmlFor={id('name')} error={errors.name}>
          <input id={id('name')} className="fin-input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)}
            placeholder={kind === 'bill' ? 'Ex.: aluguel, internet, academia' : 'Ex.: salário, aluguel recebido'} aria-invalid={!!errors.name || undefined} />
        </Field>
        <div className="pair-grid">
          <Field label="Valor" htmlFor={id('amount')} error={errors.amount_cents}>
            <input id={id('amount')} className="fin-input" inputMode="decimal" placeholder="0,00" value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9,.]/g, ''))} aria-invalid={!!errors.amount_cents || undefined} />
          </Field>
          <Field label={kind === 'bill' ? 'Dia do vencimento' : 'Dia do recebimento'} htmlFor={id('day')}
            error={errors.due_day ?? errors.day} hint="Dia 31 vira o último dia em meses curtos">
            <input id={id('day')} className="fin-input" type="number" inputMode="numeric" min={1} max={31} value={day}
              onChange={(e) => setDay(e.target.value)} aria-invalid={!!(errors.due_day ?? errors.day) || undefined} />
          </Field>
        </div>
        {asksDone && (
          <div>
            <p className="field-label" aria-hidden>{DONE_TEXT[kind].question}</p>
            <RadioGroup label={DONE_TEXT[kind].question} value={done} options={['yes', 'no'] as const} onChange={setDone}>
              {(option) => DONE_TEXT[kind][option]}
            </RadioGroup>
          </div>
        )}
        <Field label={kind === 'bill' ? 'Pagar normalmente com (opcional)' : 'Cai na conta (opcional)'} htmlFor={id('account')}>
          <select id={id('account')} className="fin-select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Escolher na hora</option>
            {accounts.data?.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        {kind === 'bill' && (
          <CategoryPicker categories={CATEGORIES} value={category} onChange={setCategory} error={errors.category} />
        )}
        <p className="field-hint">
          {editing
            ? `Valor e dia novos valem de ${monthLabel(from, 'long')} em diante. O que já foi ${kind === 'bill' ? 'pago' : 'recebido'} não muda.`
            : `Começa em ${monthLabel(start, 'long')} e se repete todo mês até você encerrar.`}
        </p>
      </Modal>
      <ConfirmDialog
        open={confirm === 'end'}
        title={`Encerrar ${label}?`}
        message={`Ela deixa de aparecer a partir de ${monthLabel(endsFrom, 'long')}. O que veio antes continua no histórico.`}
        confirmLabel="Encerrar"
        onConfirm={endHere}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        title={`Excluir ${label}?`}
        message={`Ela sai de todos os meses, inclusive dos passados. ${kind === 'bill' ? 'Os pagamentos' : 'Os recebimentos'} já registrados continuam em Gastos.`}
        confirmLabel="Excluir"
        danger
        onConfirm={deleteAll}
        onCancel={() => setConfirm(null)}
      />
    </>
  )
}
