import { useEffect, useId, useState } from 'react'
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import { AppError, errorMessage } from '@/lib/errors'
import { ACCOUNT_TYPE_LABELS, ACCOUNT_TYPES, INSTITUTIONS, type AccountType } from '@/lib/categories'
import { formatDateBR, todayLocal } from '@/lib/dates'
import { formatCentsForInput, parseBRL } from '@/lib/money'
import { useAdjustBalance, useCreateAccount, useMoney, useUpdateAccount } from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { Account } from '@/lib/types'
import { accountCreateSchema, balanceAdjustmentSchema } from '@/lib/validation'

function issuesToFields(issues: Array<{ path: PropertyKey[]; message: string }>) {
  const out: Record<string, string> = {}
  for (const i of issues) out[String(i.path[0] ?? '_')] ??= i.message
  return out
}

interface AccountFormProps {
  open: boolean
  onClose: () => void
  editing?: Account | null
  onArchive?: (a: Account) => void
  onDelete?: (a: Account) => void
}

export function AccountForm({ open, onClose, editing, onArchive, onDelete }: AccountFormProps) {
  const ids = useId()
  const id = (n: string) => `${ids}-${n}`
  const toast = useUI((s) => s.toast)
  const create = useCreateAccount()
  const update = useUpdateAccount()

  const [institution, setInstitution] = useState('outros')
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountType>('corrente')
  const [balance, setBalance] = useState('')
  const [date, setDate] = useState(todayLocal())
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setErrors({})
    setInstitution(editing?.institution ?? 'outros')
    setName(editing?.name ?? '')
    setType(editing?.type ?? 'corrente')
    setBalance('')
    setDate(todayLocal())
  }, [open, editing])

  const pickInstitution = (key: string) => {
    setInstitution(key)
    if (key === 'carteira') setType('carteira')
    if (!name.trim() || Object.values(INSTITUTIONS).some((i) => i.label === name)) {
      setName(key === 'outros' ? '' : INSTITUTIONS[key].label)
    }
  }

  const submit = async () => {
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, input: { name: name.trim(), institution, type } })
        toast('Conta atualizada.')
      } else {
        const cents = balance.trim() === '' ? 0 : parseBRL(balance)
        const payload = { name: name.trim(), institution, type, opening_balance_cents: cents ?? Number.NaN, opening_date: date }
        const check = accountCreateSchema.safeParse(payload)
        if (!check.success || cents === null) {
          const f = check.success ? {} : issuesToFields(check.error.issues)
          if (cents === null) f.opening_balance_cents = 'Informe um valor válido, por exemplo 1.234,56'
          setErrors(f)
          return
        }
        await create.mutateAsync(check.data)
        toast('Conta cadastrada.')
      }
      onClose()
    } catch (e) {
      if (e instanceof AppError && e.fields) setErrors(e.fields)
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Editar conta' : 'Nova conta'}
      footer={
        <div className="space-y-2">
          <button type="button" className="btn-primary w-full" onClick={submit} disabled={create.isPending || update.isPending}>
            {editing ? 'Salvar alterações' : 'Cadastrar conta'}
          </button>
          {editing && onArchive && onDelete && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-ghost tight flex items-center justify-center gap-2" onClick={() => onArchive(editing)}>
                {editing.archived ? <ArchiveRestore size={16} aria-hidden /> : <Archive size={16} aria-hidden />} {editing.archived ? 'Reativar' : 'Arquivar'}
              </button>
              <button type="button" className="btn-ghost tight is-danger flex items-center justify-center gap-2" onClick={() => onDelete(editing)}>
                <Trash2 size={16} aria-hidden /> Excluir
              </button>
            </div>
          )}
        </div>
      }
    >
      <fieldset>
        <legend className="field-label">Onde fica o dinheiro</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(INSTITUTIONS).map(([key, info]) => (
            <button key={key} type="button" className="chip" aria-pressed={institution === key} onClick={() => pickInstitution(key)}>{info.label}</button>
          ))}
        </div>
      </fieldset>
      <Field label="Nome da conta" htmlFor={id('name')} error={errors.name}>
        <input id={id('name')} className="fin-input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name || undefined} />
      </Field>
      <Field label="Tipo" htmlFor={id('type')}>
        <select id={id('type')} className="fin-select" value={type} onChange={(e) => setType(e.target.value as AccountType)}>
          {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{ACCOUNT_TYPE_LABELS[t]}</option>)}
        </select>
      </Field>
      {!editing && (
        <div className="pair-grid">
          <Field label="Quanto tem hoje" htmlFor={id('balance')} error={errors.opening_balance_cents} hint="Pode ser negativo">
            <input id={id('balance')} className="fin-input" inputMode="decimal" placeholder="0,00" value={balance}
              onChange={(e) => setBalance(e.target.value.replace(/[^0-9,.-]/g, ''))} aria-invalid={!!errors.opening_balance_cents || undefined} />
          </Field>
          <Field label="Saldo do dia" htmlFor={id('date')} error={errors.opening_date}>
            <input id={id('date')} type="date" className="fin-input" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
      )}
      {!editing && (
        <p className="field-hint">
          Use o saldo do começo do dia escolhido. Daí em diante, o app calcula o saldo pelos seus lançamentos.
        </p>
      )}
    </Modal>
  )
}

/** Ajuste de saldo: lança a diferença como "ajuste", sem editar o número diretamente. */
export function AdjustBalanceDialog({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const ids = useId()
  const toast = useUI((s) => s.toast)
  const adjust = useAdjustBalance()
  const money = useMoney()
  const [value, setValue] = useState('')
  const [date, setDate] = useState(todayLocal())
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (account) {
      setValue(formatCentsForInput(account.balance_cents))
      setDate(todayLocal())
      setError(null)
    }
  }, [account])

  if (!account) return null

  const submit = async () => {
    const cents = parseBRL(value)
    const check = balanceAdjustmentSchema.safeParse({ target_balance_cents: cents ?? Number.NaN, occurred_on: date })
    if (!check.success || cents === null) {
      setError('Informe um saldo válido, por exemplo 1.234,56')
      return
    }
    try {
      const res = await adjust.mutateAsync({ id: account.id, input: check.data })
      toast(res.adjusted ? `Saldo ajustado. Diferença de ${money(res.diff_cents, { signed: true })}.` : 'O saldo já estava certo.')
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Ajustar saldo de ${account.name}`}
      footer={<button type="button" className="btn-primary w-full" onClick={submit} disabled={adjust.isPending}>Ajustar saldo</button>}
    >
      <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
        O app calcula <strong>{money(account.balance_cents)}</strong> hoje. Digite o saldo que aparece no app do banco. A
        diferença entra na lista como “Ajuste de saldo” e não conta como gasto.
      </p>
      <div className="pair-grid">
        <Field label="Saldo correto" htmlFor={`${ids}-v`} error={error ?? undefined}>
          <input id={`${ids}-v`} className="fin-input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^0-9,.-]/g, ''))} />
        </Field>
        <Field label="No fim do dia" htmlFor={`${ids}-d`} hint={formatDateBR(date)}>
          <input id={`${ids}-d`} type="date" className="fin-input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
