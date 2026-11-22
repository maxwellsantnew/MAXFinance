import { useEffect, useId, useState } from 'react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import { ApiError, errorMessage } from '@/lib/api/client'
import { CATEGORY_ICONS } from '@/lib/categories'
import { formatDateBR, formatDayMonth, monthLabel, todayLocal } from '@/lib/dates'
import type { InvoiceStatus, InvoiceSummary } from '@/lib/invoice'
import { formatBRL, formatCentsForInput, parseBRL } from '@/lib/money'
import { useAccounts, useApiMutation, useTransactions, type CardWithInvoices } from '@/lib/queries'
import { useUI } from '@/lib/store'
import { cardCreateSchema, invoicePaymentSchema } from '@/lib/validation'

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; color: string }> = {
  aberta: { label: 'Aberta', color: '#60a5fa' },
  fechada: { label: 'Fechada', color: '#fbbf24' },
  vencida: { label: 'Vencida', color: '#f87171' },
  paga: { label: 'Paga', color: '#34d399' },
}

export function CardForm({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: CardWithInvoices | null }) {
  const ids = useId()
  const id = (n: string) => `${ids}-${n}`
  const toast = useUI((s) => s.toast)
  const accounts = useAccounts()
  const create = useApiMutation<Record<string, unknown>>('POST', () => '/api/cards')
  const update = useApiMutation<{ id: string; body: Record<string, unknown> }>('PATCH', (v) => `/api/cards/${v.id}`)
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
      if (editing) await update.mutateAsync({ id: editing.id, body: check.data })
      else await create.mutateAsync(check.data)
      toast(editing ? 'Cartão atualizado.' : 'Cartão cadastrado.')
      onClose()
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields)
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Editar cartão' : 'Novo cartão'}
      footer={<button type="button" className="btn-primary w-full py-3" onClick={submit} disabled={create.isPending || update.isPending}>{editing ? 'Salvar' : 'Cadastrar cartão'}</button>}>
      <Field label="Nome do cartão" htmlFor={id('name')} error={errors.name}>
        <input id={id('name')} className="fin-input" maxLength={60} placeholder="Ex: Nubank, Itaú Visa…" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name || undefined} />
      </Field>
      <Field label="Limite total" htmlFor={id('limit')} error={errors.limit_cents}>
        <input id={id('limit')} className="fin-input" inputMode="decimal" placeholder="0,00" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^0-9,.]/g, ''))} aria-invalid={!!errors.limit_cents || undefined} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Dia do fechamento" htmlFor={id('closing')} error={errors.closing_day}>
          <input id={id('closing')} className="fin-input" type="number" inputMode="numeric" min={1} max={31} value={closing} onChange={(e) => setClosing(e.target.value)} aria-invalid={!!errors.closing_day || undefined} />
        </Field>
        <Field label="Dia do vencimento" htmlFor={id('due')} error={errors.due_day}>
          <input id={id('due')} className="fin-input" type="number" inputMode="numeric" min={1} max={31} value={due} onChange={(e) => setDue(e.target.value)} aria-invalid={!!errors.due_day || undefined} />
        </Field>
      </div>
      <Field label="Conta que paga a fatura" htmlFor={id('pay')}>
        <select id={id('pay')} className="fin-select" value={payAccount} onChange={(e) => setPayAccount(e.target.value)}>
          <option value="">Escolher na hora</option>
          {accounts.data?.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
      <p className="field-hint">Compras até o dia do fechamento entram na fatura do mês; depois dele, na seguinte.</p>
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
  const pay = useApiMutation<{ body: Record<string, unknown> }>('POST', () => `/api/cards/${card?.id}/pay`)

  useEffect(() => {
    if (!card) return
    setSelected(card.invoices.find((i) => i.status === 'vencida' || i.status === 'fechada') ?? card.open_invoice ?? card.invoices[0] ?? null)
    setPaying(false)
  }, [card])

  useEffect(() => {
    if (!selected || !card) return
    setAccount(card.payment_account_id ?? accounts.data?.find((a) => !a.archived)?.id ?? '')
    setAmount(formatCentsForInput(selected.remaining_cents))
    setDate(todayLocal())
    setError(null)
  }, [selected, card, accounts.data])

  const purchases = useTransactions({ mes: selected?.invoice_month ?? '2000-01', fatura: selected?.invoice_month, card_id: card?.id, page: 1 }, !!selected && !!card)

  if (!card) return null

  const submitPay = async () => {
    const cents = parseBRL(amount)
    const check = invoicePaymentSchema.safeParse({ invoice_month: selected?.invoice_month, account_id: account, amount_cents: cents ?? Number.NaN, paid_on: date })
    if (!check.success || cents === null) {
      setError(check.success ? 'Informe um valor válido' : check.error.issues[0].message)
      return
    }
    try {
      await pay.mutateAsync({ body: check.data })
      toast('Pagamento da fatura lançado.')
      setPaying(false)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <Modal open onClose={onClose} title={`Faturas · ${card.name}`}>
      <div className="grid grid-cols-2 gap-3 text-center">
        <div className="glass rounded-xl p-3"><p className="text-xs" style={{ color: 'var(--text-muted)' }}>Limite</p><p className="font-semibold">{formatBRL(card.limit_cents)}</p></div>
        <div className="glass rounded-xl p-3"><p className="text-xs" style={{ color: 'var(--text-muted)' }}>Disponível</p><p className="font-semibold text-green-400">{formatBRL(card.available_cents)}</p></div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Faturas">
        {card.invoices.map((inv) => (
          <button key={inv.invoice_month} type="button" role="tab" aria-selected={selected?.invoice_month === inv.invoice_month}
            className="chip" onClick={() => { setSelected(inv); setPaying(false) }}>
            {monthLabel(inv.invoice_month, 'short')}/{inv.invoice_month.slice(2, 4)} · {INVOICE_STATUS[inv.status].label}
          </button>
        ))}
      </div>

      {selected && (
        <section className="glass rounded-2xl p-4 space-y-2" aria-live="polite">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Fatura de {monthLabel(selected.invoice_month, 'long')}</h3>
            <span className="text-xs font-semibold" style={{ color: INVOICE_STATUS[selected.status].color }}>{INVOICE_STATUS[selected.status].label}</span>
          </div>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Fecha {formatDateBR(selected.closing_on)} · vence {formatDateBR(selected.due_on)}
          </p>
          <div className="flex justify-between text-sm"><span>Compras</span><span>{formatBRL(selected.charges_cents)}</span></div>
          {selected.credits_cents > 0 && <div className="flex justify-between text-sm"><span>Estornos</span><span>-{formatBRL(selected.credits_cents)}</span></div>}
          {selected.payments_cents > 0 && <div className="flex justify-between text-sm"><span>Pago</span><span className="text-green-400">-{formatBRL(selected.payments_cents)}</span></div>}
          <div className="flex justify-between font-bold" style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
            <span>Falta pagar</span><span>{formatBRL(selected.remaining_cents)}</span>
          </div>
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
              <div className="grid grid-cols-2 gap-3">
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
        <section aria-label="Lançamentos da fatura" className="space-y-2">
          <h3 className="section-title">Lançamentos</h3>
          {purchases.data?.items.length === 0 && <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Nenhum lançamento nesta fatura.</p>}
          <ul className="space-y-1">
            {purchases.data?.items.map((t) => (
              <li key={t.id} className="flex items-center justify-between text-sm py-1">
                <span className="truncate"><span aria-hidden>{CATEGORY_ICONS[t.category]}</span> {formatDayMonth(t.occurred_on)} · {t.description}</span>
                <span className={t.type === 'expense' ? 'text-red-400' : 'text-green-400'}>{t.type === 'expense' ? '' : '-'}{formatBRL(t.amount_cents)}</span>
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
