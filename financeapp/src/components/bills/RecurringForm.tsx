import { useEffect, useId, useState } from 'react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { ApiError, errorMessage } from '@/lib/api/client'
import { BILL_CATEGORIES, CATEGORY_COLORS, CATEGORY_ICONS, EXPENSE_CATEGORIES } from '@/lib/categories'
import { addMonths, monthLabel, type MonthKey } from '@/lib/dates'
import { formatCentsForInput, parseBRL } from '@/lib/money'
import { qk, useAccounts, useApiMutation } from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { RecurringBill, RecurringIncome } from '@/lib/types'
import { recurringBillCreateSchema, recurringIncomeCreateSchema } from '@/lib/validation'

const CATEGORIES = [...new Set([...BILL_CATEGORIES, ...EXPENSE_CATEGORIES])]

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
  const base = kind === 'bill' ? '/api/recurring-bills' : '/api/recurring-incomes'
  const listKey = kind === 'bill' ? qk.recurringBills : qk.recurringIncomes

  const create = useApiMutation<Record<string, unknown>>('POST', () => base, [listKey])
  const update = useApiMutation<{ id: string; body: Record<string, unknown> }>(
    'PATCH', (v) => `${base}/${v.id}?a_partir_de=${month}`, [listKey],
  )
  const remove = useApiMutation<{ id: string }>('DELETE', (v) => `${base}/${v.id}`, [listKey])

  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [day, setDay] = useState('10')
  const [category, setCategory] = useState<string>('moradia')
  const [accountId, setAccountId] = useState('')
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
  }, [open, editing, kind])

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
    const check = schema.safeParse({ ...body, start_month: editing?.start_month ?? month })
    if (!check.success) {
      const next: Record<string, string> = {}
      for (const i of check.error.issues) next[String(i.path[0])] ??= i.message
      if (cents === null) next.amount_cents = 'Informe um valor válido, por exemplo 1.234,56'
      setErrors(next)
      return
    }
    try {
      if (editing) await update.mutateAsync({ id: editing.id, body })
      else await create.mutateAsync({ ...body, start_month: month })
      toast(editing ? `Alterações valem a partir de ${monthLabel(month, 'long')}.` : 'Cadastrado. Ele vai aparecer todo mês.')
      onClose()
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields)
      toast(errorMessage(e), 'error')
    }
  }

  const endHere = async () => {
    if (!editing) return
    setConfirm(null)
    try {
      // Encerra depois do mês anterior: some deste mês em diante (se ainda pendente).
      const end = addMonths(month, -1) >= editing.start_month ? addMonths(month, -1) : editing.start_month
      await update.mutateAsync({ id: editing.id, body: { end_month: end } })
      toast(`Encerrada. Não aparece mais a partir de ${monthLabel(addMonths(end, 1), 'long')}.`)
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const deleteAll = async () => {
    if (!editing) return
    setConfirm(null)
    try {
      await remove.mutateAsync({ id: editing.id })
      toast('Excluída. Os pagamentos já lançados continuam no histórico.')
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const label = kind === 'bill' ? 'conta fixa' : 'renda fixa'
  const busy = create.isPending || update.isPending || remove.isPending

  return (
    <>
      <Modal
        open={open && !confirm}
        onClose={onClose}
        title={editing ? `Editar ${label}` : kind === 'bill' ? 'Nova conta fixa' : 'Nova renda fixa'}
        footer={
          <div className="space-y-2">
            <button type="button" className="btn-primary w-full py-3" onClick={submit} disabled={busy}>
              {busy ? 'Salvando…' : editing ? 'Salvar' : 'Cadastrar'}
            </button>
            {editing && (
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="btn-ghost" onClick={() => setConfirm('end')}>Encerrar</button>
                <button type="button" className="btn-ghost" style={{ color: '#f87171' }} onClick={() => setConfirm('delete')}>Excluir</button>
              </div>
            )}
          </div>
        }
      >
        <Field label="Nome" htmlFor={id('name')} error={errors.name}>
          <input id={id('name')} className="fin-input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)}
            placeholder={kind === 'bill' ? 'Ex: Aluguel, Internet, Academia…' : 'Ex: Salário, Aluguel recebido…'} aria-invalid={!!errors.name || undefined} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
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
        <Field label={kind === 'bill' ? 'Pagar normalmente com (opcional)' : 'Cai na conta (opcional)'} htmlFor={id('account')}>
          <select id={id('account')} className="fin-select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Escolher na hora</option>
            {accounts.data?.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        {kind === 'bill' && (
          <fieldset>
            <legend className="field-label">Categoria</legend>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {CATEGORIES.map((c) => (
                <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
                  className="py-2 rounded-xl text-xs flex flex-col items-center gap-1 min-h-[52px]"
                  style={{
                    background: category === c ? CATEGORY_COLORS[c] + '33' : 'var(--bg-card2)',
                    border: `1px solid ${category === c ? CATEGORY_COLORS[c] : 'var(--border)'}`,
                    color: category === c ? CATEGORY_COLORS[c] : 'var(--text-secondary)',
                  }}>
                  <span aria-hidden>{CATEGORY_ICONS[c]}</span><span>{c}</span>
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <p className="field-hint">
          {editing
            ? `Valor e dia novos valem para ${monthLabel(month, 'long')} em diante, nas ocorrências ainda pendentes.`
            : `Começa em ${monthLabel(month, 'long')} e se repete todo mês até você encerrar.`}
        </p>
      </Modal>
      <ConfirmDialog
        open={confirm === 'end'}
        title={`Encerrar ${label}?`}
        message={`Ela deixa de aparecer a partir de ${monthLabel(month, 'long')}. Meses anteriores continuam no histórico.`}
        confirmLabel="Encerrar"
        onConfirm={endHere}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        title={`Excluir ${label}?`}
        message="Todas as ocorrências (inclusive de meses passados) serão removidas. Os lançamentos já feitos continuam no extrato."
        confirmLabel="Excluir"
        danger
        onConfirm={deleteAll}
        onCancel={() => setConfirm(null)}
      />
    </>
  )
}
