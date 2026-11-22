import { useEffect, useId, useState } from 'react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import SourceSelect, { type Source } from '@/components/ui/SourceSelect'
import { errorMessage } from '@/lib/api/client'
import { monthKey, todayLocal, type ISODate } from '@/lib/dates'
import { formatBRL, formatCentsForInput, parseBRL } from '@/lib/money'
import { useAccounts, useCards } from '@/lib/queries'
import { useUI } from '@/lib/store'
import { isoDateSchema } from '@/lib/validation'

export interface SettleTarget {
  kind: 'bill' | 'income'
  id: string
  name: string
  amount_cents: number
  date: ISODate
  default_account_id: string | null
}

interface Props {
  target: SettleTarget | null
  onClose: () => void
  onConfirm: (body: Record<string, unknown>) => Promise<unknown>
}

/** Marcar conta como paga (ou renda como recebida): cria o lançamento na conta escolhida. */
export default function SettleDialog({ target, onClose, onConfirm }: Props) {
  const ids = useId()
  const accounts = useAccounts()
  const cards = useCards()
  const toast = useUI((s) => s.toast)
  const [source, setSource] = useState<Source>(null)
  const [date, setDate] = useState('')
  const [amount, setAmount] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!target) return
    const today = todayLocal()
    const fallback = target.default_account_id ?? accounts.data?.find((a) => !a.archived)?.id ?? null
    setSource(fallback ? { kind: 'account', id: fallback } : null)
    // Mês atual: hoje. Outro mês: a data do vencimento/recebimento.
    setDate(monthKey(target.date) === monthKey(today) ? today : target.date)
    setAmount(formatCentsForInput(target.amount_cents))
    setErrors({})
  }, [target, accounts.data])

  if (!target) return null
  const isBill = target.kind === 'bill'

  const submit = async () => {
    const cents = parseBRL(amount)
    const next: Record<string, string> = {}
    if (!source) next.source = 'Escolha de onde saiu (ou onde entrou) o dinheiro'
    if (cents === null || cents <= 0) next.amount = 'Informe um valor válido'
    if (!isoDateSchema.safeParse(date).success) next.date = 'Data inválida'
    setErrors(next)
    if (Object.keys(next).length || !source || cents === null) return
    setBusy(true)
    try {
      const body = isBill
        ? { paid_on: date, amount_cents: cents, account_id: source.kind === 'account' ? source.id : null, card_id: source.kind === 'card' ? source.id : null }
        : { received_on: date, amount_cents: cents, account_id: source.id }
      await onConfirm(body)
      toast(isBill ? `${target.name} paga.` : `${target.name} recebida.`)
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isBill ? `Pagar ${target.name}` : `Receber ${target.name}`}
      footer={
        <button type="button" className="btn-primary w-full py-3" onClick={submit} disabled={busy}>
          {busy ? 'Salvando…' : isBill ? `Confirmar pagamento de ${parseBRL(amount) !== null ? formatBRL(parseBRL(amount)!) : ''}` : 'Confirmar recebimento'}
        </button>
      }
    >
      <Field label={isBill ? 'Pago com' : 'Recebido em'} htmlFor={`${ids}-src`} error={errors.source}>
        <SourceSelect id={`${ids}-src`} value={source} onChange={setSource} accounts={accounts.data ?? []} cards={cards.data ?? []}
          allowCards={isBill} invalid={!!errors.source} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Data" htmlFor={`${ids}-date`} error={errors.date}>
          <input id={`${ids}-date`} type="date" className="fin-input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Valor" htmlFor={`${ids}-amount`} error={errors.amount}>
          <input id={`${ids}-amount`} className="fin-input" inputMode="decimal" value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9,.]/g, ''))} aria-invalid={!!errors.amount || undefined} />
        </Field>
      </div>
      <p className="field-hint">Isso cria um lançamento vinculado. Se você excluir o lançamento, a conta volta para pendente.</p>
    </Modal>
  )
}
