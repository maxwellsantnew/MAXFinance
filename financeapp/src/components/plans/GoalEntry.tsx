import { useEffect, useId, useState } from 'react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import { todayLocal } from '@/lib/dates'
import { createTransaction } from '@/lib/engine/ledger'
import { addGoalEntry } from '@/lib/engine/planning'
import type { VaultData } from '@/lib/engine/schema'
import { formatCentsForInput } from '@/lib/money'
import { useAccounts, useChange, type GoalView } from '@/lib/queries'
import { goalEntrySchema } from '@/lib/validation'
import { MoneyField, toCents, useForm, useMoneyText } from './parts'

export type EntryMode = 'save' | 'take'

interface EntryVars {
  goal: { id: string; name: string; account_id: string | null }
  input: { amount_cents: number; occurred_on: string }
  /** Conta do outro lado da transferência. Vazio = só anotar na meta. */
  other: string
}

/** A meta e a transferência entre contas são gravadas juntas: ou entram as duas, ou nenhuma. */
function moveGoalMoney(d: VaultData, { goal, input, other }: EntryVars) {
  addGoalEntry(d, goal.id, input)
  if (!other || !goal.account_id) return
  const [from, to] = input.amount_cents > 0 ? [other, goal.account_id] : [goal.account_id, other]
  createTransaction(d, {
    type: 'transfer', amount_cents: Math.abs(input.amount_cents), occurred_on: input.occurred_on, account_id: from, transfer_account_id: to,
    description: `${input.amount_cents > 0 ? 'Guardado para' : 'Retirado de'} ${goal.name}`,
  })
}

interface Props { goal: GoalView; mode: EntryMode; onClose: () => void }

export default function GoalEntry({ goal, mode, onClose }: Props) {
  const ids = useId()
  const money = useMoneyText()
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived)
  const move = useChange(moveGoalMoney)
  const saving = mode === 'save'
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayLocal())
  const [other, setOther] = useState('')
  const home = accounts.find((a) => a.id === goal.account_id)
  const others = accounts.filter((a) => a.id !== goal.account_id)

  useEffect(() => {
    setAmount(saving && goal.pending_this_month_cents > 0 ? formatCentsForInput(goal.pending_this_month_cents) : '')
    setOther(home ? (others.find((a) => a.type === 'corrente') ?? others[0])?.id ?? '' : '')
    // Só ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal.id, mode])

  const cents = toCents(amount)
  const { errors, busy, submit } = useForm({
    schema: goalEntrySchema, payload: { amount_cents: saving ? cents : -cents, occurred_on: date },
    save: (input) => move.mutateAsync({ goal, input: input as EntryVars['input'], other }),
    done: !saving ? 'Dinheiro retirado da meta.' : cents >= goal.missing_cents && goal.missing_cents > 0 ? 'Meta alcançada. Parabéns!' : 'Dinheiro guardado.',
  })
  const save = async () => { if (await submit()) onClose() }

  return (
    <Modal open onClose={onClose} title={saving ? `Guardar para ${goal.name}` : `Retirar de ${goal.name}`}
      footer={<button type="button" className="btn-primary w-full" onClick={save} disabled={busy}>{busy ? 'Salvando…' : saving ? 'Guardar' : 'Retirar'}</button>}>
      <p className="text-sm text-soft">{saving
        ? goal.missing_cents > 0 ? <>Faltam <strong>{money(goal.missing_cents)}</strong> para a meta.</> : 'Você já chegou na meta. Dá para guardar mais, se quiser.'
        : <>Há <strong>{money(goal.saved_cents)}</strong> guardados.</>}</p>
      <MoneyField id={`${ids}-v`} label="Valor" value={amount} onChange={setAmount} error={errors.amount_cents} />
      {home && others.length > 0 && (
        <Field label={saving ? `De onde sai para ${home.name}?` : `Para onde vai, saindo de ${home.name}?`} htmlFor={`${ids}-o`}
          hint={other ? 'O app registra a transferência entre as duas contas junto.' : 'Só anota na meta, sem mexer no saldo das contas.'}>
          <select id={`${ids}-o`} className="fin-select" value={other} onChange={(e) => setOther(e.target.value)}>
            {others.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            <option value="">{saving ? 'O dinheiro já está lá' : 'Só anotar na meta'}</option>
          </select>
        </Field>
      )}
      <Field label="Data" htmlFor={`${ids}-d`} error={errors.occurred_on}>
        <input id={`${ids}-d`} type="date" className="fin-input" max={todayLocal()} value={date} onChange={(e) => setDate(e.target.value)} aria-invalid={!!errors.occurred_on || undefined} />
      </Field>
      {!home && <p className="field-hint">{saving ? 'O dinheiro continua na sua conta, mas sai do “Livre até o salário”.' : 'O dinheiro volta a contar no “Livre até o salário”.'}</p>}
    </Modal>
  )
}
