import { useEffect, useId, useState } from 'react'
import { SkipForward } from 'lucide-react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import SourceSelect, { type Source } from '@/components/ui/SourceSelect'
import { errorMessage } from '@/lib/errors'
import { monthKey, todayLocal, type ISODate } from '@/lib/dates'
import { formatCentsForInput, parseBRL } from '@/lib/money'
import { useAccounts, useCards, useMoney } from '@/lib/queries'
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
  /** "Este mês não": tira do mês sem criar lançamento. */
  onSkip?: () => Promise<unknown>
}

/** Marcar conta como paga (ou renda como recebida): cria o lançamento na conta escolhida. */
export default function SettleDialog({ target, onClose, onConfirm, onSkip }: Props) {
  const ids = useId()
  const accounts = useAccounts()
  const cards = useCards()
  const toast = useUI((s) => s.toast)
  const money = useMoney()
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
      toast(isBill ? `Pagamento de ${target.name} registrado.` : `Recebimento de ${target.name} registrado.`)
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }
  const skip = async () => {
    setBusy(true)
    try {
      await onSkip?.()
      toast(`${target.name} ficou fora deste mês.`)
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }
  const cents = parseBRL(amount)

  return (
    <Modal
      open
      onClose={onClose}
      title={isBill ? `Pagar ${target.name}` : `Receber ${target.name}`}
      footer={
        <div className="space-y-2">
          <button type="button" className="btn-primary w-full" onClick={submit} disabled={busy}>
            {busy ? 'Salvando…' : isBill ? `Marcar como paga${cents ? `: ${money(cents)}` : ''}` : `Marcar como recebida${cents ? `: ${money(cents)}` : ''}`}
          </button>
          {onSkip && (
            <button type="button" className="btn-ghost w-full flex items-center justify-center gap-2" onClick={skip} disabled={busy}>
              <SkipForward size={16} aria-hidden /> {isBill ? 'Não vou pagar neste mês' : 'Não vou receber neste mês'}
            </button>
          )}
        </div>
      }
    >
      <Field label={isBill ? 'Saiu de onde' : 'Entrou onde'} htmlFor={`${ids}-src`} error={errors.source}>
        <SourceSelect id={`${ids}-src`} value={source} onChange={setSource} accounts={accounts.data ?? []} cards={cards.data ?? []}
          allowCards={isBill} invalid={!!errors.source} />
      </Field>
      <div className="pair-grid">
        <Field label="Data" htmlFor={`${ids}-date`} error={errors.date}>
          <input id={`${ids}-date`} type="date" className="fin-input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Valor" htmlFor={`${ids}-amount`} error={errors.amount}>
          <input id={`${ids}-amount`} className="fin-input" inputMode="decimal" value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9,.]/g, ''))} aria-invalid={!!errors.amount || undefined} />
        </Field>
      </div>
      <p className="field-hint">
        {isBill ? 'O app não paga por você: ele só registra. O valor entra nos seus gastos e sai do saldo.' : 'O valor entra no saldo da conta escolhida.'}
      </p>
    </Modal>
  )
}
