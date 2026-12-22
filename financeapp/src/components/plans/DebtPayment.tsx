import { useEffect, useId, useState } from 'react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import SourceSelect, { type Source } from '@/components/ui/SourceSelect'
import { currentMonthKey, monthLabel, todayLocal } from '@/lib/dates'
import { formatCentsForInput } from '@/lib/money'
import { useAccounts, usePayDebt, type DebtView } from '@/lib/queries'
import { debtPaymentSchema } from '@/lib/validation'
import { MoneyField, toCents, useForm, useMoneyText } from './parts'

export type PaymentMode = 'installment' | 'extra'

interface Props { debt: DebtView; mode: PaymentMode; onClose: () => void }

/** Pagar a parcela do mês (com os juros) ou um valor extra, que abate direto do que falta. */
export default function DebtPayment({ debt, mode, onClose }: Props) {
  const ids = useId()
  const money = useMoneyText()
  const accounts = useAccounts().data ?? []
  const pay = usePayDebt()
  const extra = mode === 'extra'
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayLocal())
  const [source, setSource] = useState<Source>(null)

  useEffect(() => {
    setAmount(!extra && debt.next ? formatCentsForInput(debt.next.amount_cents) : '')
    const usual = accounts.find((a) => a.id === debt.account_id && !a.archived) ?? accounts.find((a) => !a.archived)
    setSource(usual ? { kind: 'account', id: usual.id } : null)
    // Só ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debt.id, mode])

  const month = debt.next?.month ?? currentMonthKey()
  const interest = extra ? 0 : (debt.next?.interest_cents ?? 0)
  const cents = toCents(amount)
  const after = debt.balance_cents + interest - cents

  const { errors, busy, submit } = useForm({
    schema: debtPaymentSchema, payload: { month, extra, paid_on: date, account_id: source?.id ?? '', amount_cents: cents },
    save: (input) => pay.mutateAsync({ id: debt.id, input }),
    done: after === 0 ? 'Dívida quitada. Parabéns!' : extra ? 'Valor extra registrado.' : 'Parcela paga.',
  })
  const save = async () => { if (await submit()) onClose() }

  return (
    <Modal open onClose={onClose} title={extra ? `Pagar a mais: ${debt.name}` : `Pagar ${debt.name}`}
      footer={<button type="button" className="btn-primary w-full" onClick={save} disabled={busy}>{busy ? 'Salvando…' : extra ? 'Registrar valor extra' : `Pagar parcela de ${monthLabel(month, 'long').split(' ')[0]}`}</button>}>
      <p className="text-sm text-soft">
        {extra
          ? 'O valor extra abate direto do que falta, e os juros dos próximos meses ficam menores. A parcela do mês continua valendo.'
          : `Parcela de ${monthLabel(month, 'long')}. O pagamento entra nos seus gastos, na categoria dívidas.`}
      </p>
      <MoneyField id={`${ids}-v`} label="Valor" value={amount} onChange={setAmount} error={errors.amount_cents} />
      <Field label="Saiu de qual conta?" htmlFor={`${ids}-a`} error={errors.account_id ? 'Escolha a conta' : undefined}>
        <SourceSelect id={`${ids}-a`} value={source} onChange={setSource} accounts={accounts} allowCards={false} placeholder="Escolha a conta" invalid={!!errors.account_id} />
      </Field>
      <Field label="Data" htmlFor={`${ids}-d`} error={errors.paid_on}>
        <input id={`${ids}-d`} type="date" className="fin-input" value={date} onChange={(e) => setDate(e.target.value)} aria-invalid={!!errors.paid_on || undefined} />
      </Field>
      {after >= 0 && (
        <p className="inset text-sm">
          {interest > 0 && <span className="block text-soft">Desta parcela, {money(Math.min(interest, cents))} são juros.</span>}
          {after === 0 ? <strong>Com este pagamento, a dívida acaba.</strong> : <span>Depois deste pagamento, faltam <strong>{money(after)}</strong>.</span>}
        </p>
      )}
    </Modal>
  )
}
