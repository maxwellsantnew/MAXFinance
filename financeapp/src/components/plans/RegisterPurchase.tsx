import { useEffect, useId, useState } from 'react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import type { Source } from '@/components/ui/SourceSelect'
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS } from '@/lib/categories'
import { monthLabel, todayLocal, type MonthKey } from '@/lib/dates'
import { useAccounts, useCards, useCreateDebt, useCreateInstallments, useCreateTransaction, type PurchaseTest } from '@/lib/queries'
import { debtCreateSchema, installmentCreateSchema, transactionCreateSchema } from '@/lib/validation'
import { debtFromPurchase } from './logic'
import { CategoryPicker, useForm, useMoneyText } from './parts'

const METHODS = PAYMENT_METHODS.filter((m) => m !== 'credito' && m !== 'transferencia')

interface Props {
  open: boolean
  onClose: () => void
  onDone: () => void
  test: PurchaseTest
  source: NonNullable<Source>
  firstMonth: MonthKey
}

/** Transforma a simulação em lançamento de verdade. */
export default function RegisterPurchase({ open, onClose, onDone, test, source, firstMonth }: Props) {
  const ids = useId()
  const money = useMoneyText()
  const createTransaction = useCreateTransaction()
  const createInstallments = useCreateInstallments()
  const createDebt = useCreateDebt()
  const cardName = useCards().data?.find((c) => c.id === source.id)?.name
  const accountName = useAccounts().data?.find((a) => a.id === source.id)?.name
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('outros')
  const [method, setMethod] = useState<string>('pix')
  const onCard = source.kind === 'card'
  const split = test.installments > 1

  const today = todayLocal()
  const text = description.trim()
  const total_cents = test.total_cents
  const form = useForm(
    onCard && split ? {
      schema: installmentCreateSchema, save: createInstallments.mutateAsync, done: 'Compra registrada. As parcelas já estão nas faturas.',
      payload: { card_id: source.id, description: text, category, total_cents, installments: test.installments, occurred_on: today },
    } : split ? {
      schema: debtCreateSchema, save: createDebt.mutateAsync, done: 'Compra registrada em Dívidas.',
      payload: debtFromPurchase({ description: text, total_cents, installments: test.installments, account_id: source.id, today }),
    } : {
      schema: transactionCreateSchema, save: createTransaction.mutateAsync, done: 'Compra registrada.',
      payload: {
        type: 'expense', amount_cents: total_cents, description: text, category, occurred_on: today,
        ...(onCard ? { card_id: source.id } : { account_id: source.id, payment_method: method }),
      },
    },
  )
  const { errors, busy, reset } = form
  const name = errors.description ?? (errors.name && 'Informe uma descrição')
  const save = async () => { if (await form.submit()) onDone() }

  useEffect(() => {
    if (!open) return
    setDescription('')
    setCategory('outros')
    reset()
  }, [open, reset])

  return (
    <Modal open={open} onClose={onClose} title="Registrar compra"
      footer={<button type="button" className="btn-primary w-full" onClick={save} disabled={busy}>{busy ? 'Salvando…' : 'Registrar compra'}</button>}>
      <p className="inset text-sm">
        <strong>{split ? `${test.installments} parcelas, ${money(test.total_cents)} no total` : `${money(test.total_cents)} à vista`}</strong>
        <span className="block text-soft">
          {onCard ? `${cardName}, ${split ? 'começando na' : 'na'} fatura de ${monthLabel(firstMonth, 'long')}` : `${accountName}, ${split ? 'a primeira parcela vence hoje' : 'com a data de hoje'}`}
        </span>
      </p>
      <Field label="O que é?" htmlFor={`${ids}-d`} error={name}>
        <input id={`${ids}-d`} className="fin-input" maxLength={60} placeholder="Ex.: Celular novo" value={description}
          onChange={(e) => setDescription(e.target.value)} aria-invalid={!!name || undefined} aria-describedby={name ? `${ids}-d-error` : undefined} />
      </Field>
      {!onCard && split
        ? <p className="field-hint">Como não é no cartão, a compra entra em Dívidas como um carnê sem juros. Lá você marca cada parcela paga.</p>
        : <CategoryPicker value={category} onChange={setCategory} error={errors.category} />}
      {!onCard && !split && (
        <div role="group" aria-label="Forma de pagamento">
          <p className="field-label">Forma de pagamento</p>
          <div className="quick">
            {METHODS.map((m) => <button key={m} type="button" className="chip" aria-pressed={method === m} onClick={() => setMethod(m)}>{PAYMENT_METHOD_LABELS[m]}</button>)}
          </div>
        </div>
      )}
      {errors.total_cents && <p role="alert" className="field-error">{errors.total_cents}</p>}
    </Modal>
  )
}
