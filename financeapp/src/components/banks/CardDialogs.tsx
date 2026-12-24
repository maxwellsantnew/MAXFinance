import { useEffect, useId, useRef, useState } from 'react'
import { Archive, CalendarDays, CircleAlert, CircleCheck, CircleDot, LockKeyhole, Trash2, type LucideIcon } from 'lucide-react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import { AppError, errorMessage } from '@/lib/errors'
import { CATEGORY_ICONS } from '@/lib/categories'
import { formatDateBR, formatDayMonth, monthLabel, todayLocal } from '@/lib/dates'
import { isPaidOff, type InvoiceStatus, type InvoiceSummary } from '@/lib/invoice'
import { formatCentsForInput, parseBRL } from '@/lib/money'
import { useAccounts, useCreateCard, useMoney, usePayInvoice, useTransactions, useUpdateCard, type CardWithInvoices } from '@/lib/queries'
import { useUI } from '@/lib/store'
import { cardCreateSchema, invoicePaymentSchema } from '@/lib/validation'
import { groupInvoices, invoiceState, invoiceToPay } from './invoices'

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; color: string; icon: LucideIcon }> = {
  aberta: { label: 'Aberta', color: 'var(--accent)', icon: CircleDot },
  fechada: { label: 'Fechada', color: 'var(--warning)', icon: LockKeyhole },
  vencida: { label: 'Vencida', color: 'var(--negative)', icon: CircleAlert },
  paga: { label: 'Paga', color: 'var(--positive)', icon: CircleCheck },
}

export function InvoiceStatusTag({ status }: { status: InvoiceStatus }) {
  const { label, color, icon: Icon } = INVOICE_STATUS[status]
  return <span className="status-tag" style={{ color }}><Icon size={14} aria-hidden /> {label}</span>
}

interface CardFormProps {
  open: boolean
  onClose: () => void
  editing?: CardWithInvoices | null
  onArchive?: (c: CardWithInvoices) => void
  onDelete?: (c: CardWithInvoices) => void
}

export function CardForm({ open, onClose, editing, onArchive, onDelete }: CardFormProps) {
  const ids = useId()
  const id = (n: string) => `${ids}-${n}`
  const toast = useUI((s) => s.toast)
  const accounts = useAccounts()
  const create = useCreateCard()
  const update = useUpdateCard()
  const [name, setName] = useState('')
  const [limit, setLimit] = useState('')
  const [closing, setClosing] = useState('3')
  const [due, setDue] = useState('10')
  const [payAccount, setPayAccount] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setErrors({})
    setName(editing?.name ?? '')
    setLimit(editing ? formatCentsForInput(editing.limit_cents) : '')
    setClosing(String(editing?.closing_day ?? 3))
    setDue(String(editing?.due_day ?? 10))
    setPayAccount(editing?.payment_account_id ?? accounts.data?.find((a) => !a.archived)?.id ?? '')
  }, [open, editing, accounts.data])

  const submit = async () => {
    const cents = parseBRL(limit)
    const payload = {
      name: name.trim(), limit_cents: cents ?? Number.NaN, closing_day: Number(closing), due_day: Number(due),
      payment_account_id: payAccount || null,
    }
    const check = cardCreateSchema.safeParse(payload)
    if (!check.success || cents === null) {
      const f: Record<string, string> = {}
      if (!check.success) for (const i of check.error.issues) f[String(i.path[0])] ??= i.message
      if (cents === null) f.limit_cents = 'Informe um valor válido, por exemplo 5.000,00'
      setErrors(f)
      return
    }
    try {
      if (editing) await update.mutateAsync({ id: editing.id, input: check.data })
      else await create.mutateAsync(check.data)
      toast(editing ? 'Cartão atualizado.' : 'Cartão cadastrado.')
      onClose()
    } catch (e) {
      if (e instanceof AppError && e.fields) setErrors(e.fields)
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Editar cartão' : 'Novo cartão'}
      footer={
        <div className="space-y-2">
          <button type="button" className="btn-primary w-full" onClick={submit} disabled={create.isPending || update.isPending}>{editing ? 'Salvar alterações' : 'Cadastrar cartão'}</button>
          {editing && onArchive && onDelete && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-ghost tight flex items-center justify-center gap-2" onClick={() => onArchive(editing)}><Archive size={16} aria-hidden /> Arquivar</button>
              <button type="button" className="btn-ghost tight is-danger flex items-center justify-center gap-2" onClick={() => onDelete(editing)}><Trash2 size={16} aria-hidden /> Excluir</button>
            </div>
          )}
        </div>
      }>
      <Field label="Nome do cartão" htmlFor={id('name')} error={errors.name}>
        <input id={id('name')} className="fin-input" maxLength={60} placeholder="Ex.: Nubank, Itaú Visa" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name || undefined} />
      </Field>
      <Field label="Limite total" htmlFor={id('limit')} error={errors.limit_cents}>
        <input id={id('limit')} className="fin-input" inputMode="decimal" placeholder="0,00" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^0-9,.]/g, ''))} aria-invalid={!!errors.limit_cents || undefined} />
      </Field>
      <div className="pair-grid">
        <Field label="Dia do fechamento" htmlFor={id('closing')} error={errors.closing_day}>
          <input id={id('closing')} className="fin-input" type="number" inputMode="numeric" min={1} max={31} value={closing} onChange={(e) => setClosing(e.target.value)} aria-invalid={!!errors.closing_day || undefined} />
        </Field>
        <Field label="Dia do vencimento" htmlFor={id('due')} error={errors.due_day}>
          <input id={id('due')} className="fin-input" type="number" inputMode="numeric" min={1} max={31} value={due} onChange={(e) => setDue(e.target.value)} aria-invalid={!!errors.due_day || undefined} />
        </Field>
      </div>
      {editing && <p className="field-hint">Vale para compras novas. As antigas não mudam de fatura.</p>}
      <Field label="Conta que paga a fatura" htmlFor={id('pay')}>
        <select id={id('pay')} className="fin-select" value={payAccount} onChange={(e) => setPayAccount(e.target.value)}>
          <option value="">Escolher na hora</option>
          {accounts.data?.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
      <p className="field-hint">Compras até o dia do fechamento entram na fatura do mês. Depois dele, na seguinte. Os dois dias aparecem na sua fatura.</p>
    </Modal>
  )
}

export function InvoicesDialog({ card, onClose }: { card: CardWithInvoices | null; onClose: () => void }) {
  const ids = useId()
  const toast = useUI((s) => s.toast)
  const accounts = useAccounts()
  const [selected, setSelected] = useState<InvoiceSummary | null>(null)
  const [paying, setPaying] = useState(false)
  const [account, setAccount] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayLocal())
  const [error, setError] = useState<string | null>(null)
  const pay = usePayInvoice()
  const shown = useRef<string | null>(null)
  const money = useMoney()

  useEffect(() => {
    if (!card) { shown.current = null; return }
    // Depois de pagar, continua na mesma fatura para a pessoa ver que ficou paga.
    const staying = shown.current === card.id
    shown.current = card.id
    setSelected((current) => (staying && card.invoices.find((i) => i.invoice_month === current?.invoice_month)) || invoiceToPay(card))
    setPaying(false)
  }, [card])

  useEffect(() => {
    if (!selected || !card) return
    setAccount(card.payment_account_id ?? accounts.data?.find((a) => !a.archived)?.id ?? '')
    setAmount(formatCentsForInput(selected.remaining_cents))
    setDate(todayLocal())
    setError(null)
  }, [selected, card, accounts.data])

  const purchases = useTransactions({ mes: selected?.invoice_month ?? '2000-01', fatura: selected?.invoice_month, card_id: card?.id, page: 1 })

  if (!card) return null
  const { unpaid, paid } = groupInvoices(card)

  const submitPay = async () => {
    const cents = parseBRL(amount)
    const check = invoicePaymentSchema.safeParse({ invoice_month: selected?.invoice_month, account_id: account, amount_cents: cents ?? Number.NaN, paid_on: date })
    if (!check.success || cents === null) {
      setError(check.success ? 'Informe um valor válido' : check.error.issues[0].message)
      return
    }
    setError(null)
    try {
      await pay.mutateAsync({ id: card.id, input: check.data })
      toast('Pagamento da fatura registrado.')
      setPaying(false)
    } catch (e) {
      if (e instanceof AppError && e.fields?.amount_cents && selected) setError(`Falta pagar só ${money(selected.remaining_cents)}`)
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <Modal open onClose={onClose} title={`Faturas de ${card.name}`}>
      <Field label="Qual fatura" htmlFor={`${ids}-inv`}>
        <select id={`${ids}-inv`} className="fin-select" value={selected?.invoice_month ?? ''}
          onChange={(e) => { setSelected(card.invoices.find((i) => i.invoice_month === e.target.value) ?? null); setPaying(false) }}>
          {unpaid.map((inv) => <option key={inv.invoice_month} value={inv.invoice_month}>{monthLabel(inv.invoice_month)} ({invoiceState(inv, card)})</option>)}
          {paid.length > 0 && (
            <optgroup label="Pagas">
              {paid.map((inv) => <option key={inv.invoice_month} value={inv.invoice_month}>{monthLabel(inv.invoice_month)}</option>)}
            </optgroup>
          )}
        </select>
      </Field>

      {selected && (
        <section className="note-card space-y-2" aria-live="polite" aria-label={`Fatura de ${monthLabel(selected.invoice_month, 'long')}`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted">Falta pagar</p>
            {isPaidOff(selected) ? <InvoiceStatusTag status="paga" />
              : invoiceState(selected, card) === 'futura' ? <span className="status-tag text-muted"><CalendarDays size={14} aria-hidden /> Futura</span>
                : <InvoiceStatusTag status={selected.status} />}
          </div>
          <p className="big-number">{money(selected.remaining_cents)}</p>
          <p className="text-xs text-muted">
            {selected.closing_on >= todayLocal() ? 'Fecha' : 'Fechou'} em {formatDateBR(selected.closing_on)} e {selected.due_on >= todayLocal() ? 'vence' : 'venceu'} em {formatDateBR(selected.due_on)}
          </p>
          <div className="flex justify-between text-sm"><span>Compras</span><span>{money(selected.charges_cents)}</span></div>
          {selected.credits_cents > 0 && <div className="flex justify-between text-sm"><span>Estornos</span><span>-{money(selected.credits_cents)}</span></div>}
          {selected.payments_cents > 0 && <div className="flex justify-between text-sm"><span>Pago</span><span className="text-positive">-{money(selected.payments_cents)}</span></div>}
          {selected.remaining_cents > 0 && !paying && (
            <button type="button" className="btn-primary w-full mt-2" onClick={() => setPaying(true)}>Pagar fatura</button>
          )}
          {paying && (
            <div className="space-y-3 pt-2">
              <Field label="Pagar com a conta" htmlFor={`${ids}-acc`}>
                <select id={`${ids}-acc`} className="fin-select" value={account} onChange={(e) => setAccount(e.target.value)}>
                  <option value="" disabled>Escolha a conta</option>
                  {accounts.data?.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <div className="pair-grid">
                <Field label="Valor" htmlFor={`${ids}-amt`} error={error ?? undefined}>
                  <input id={`${ids}-amt`} className="fin-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9,.]/g, ''))} />
                </Field>
                <Field label="Data" htmlFor={`${ids}-dt`}>
                  <input id={`${ids}-dt`} type="date" className="fin-input" value={date} onChange={(e) => setDate(e.target.value)} />
                </Field>
              </div>
              <button type="button" className="btn-primary w-full" onClick={submitPay} disabled={pay.isPending}>Confirmar pagamento</button>
            </div>
          )}
        </section>
      )}

      {selected && (
        <section aria-label="Compras desta fatura" className="space-y-2">
          <h3 className="text-sm font-semibold">Compras desta fatura</h3>
          {purchases.data?.items.length === 0 && <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Nenhum lançamento nesta fatura.</p>}
          <ul className="space-y-1">
            {purchases.data?.items.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-sm py-1.5">
                <span aria-hidden>{CATEGORY_ICONS[t.category]}</span>
                <span className="flex-1 min-w-0">
                  <span className="block break-words">{t.description}</span>
                  <span className="block text-xs text-muted">{formatDayMonth(t.occurred_on)}{t.installment_total ? ` · parcela ${t.installment_number} de ${t.installment_total}` : ''}</span>
                </span>
                <span className={`whitespace-nowrap font-medium ${t.type === 'expense' ? '' : 'text-positive'}`}>{t.type === 'expense' ? '' : '-'}{money(t.amount_cents)}</span>
              </li>
            ))}
          </ul>
          {purchases.data && purchases.data.total > purchases.data.items.length && (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Mostrando {purchases.data.items.length} de {purchases.data.total}. Veja todos em Gastos.</p>
          )}
        </section>
      )}
    </Modal>
  )
}
