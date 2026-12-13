import { useEffect, useId, useMemo, useState } from 'react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import SourceSelect, { type Source } from '@/components/ui/SourceSelect'
import { errorMessage, ApiError } from '@/lib/api/client'
import {
  CATEGORY_COLORS, CATEGORY_ICONS, EXPENSE_CATEGORIES, INCOME_CATEGORIES, PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS, type PaymentMethod,
} from '@/lib/categories'
import { monthKey, monthLabel, monthStart, todayLocal, type MonthKey } from '@/lib/dates'
import { formatBRL, formatCentsForInput, parseBRL } from '@/lib/money'
import { isPendingTransaction, useAccounts, useCards, useCreateTransaction, useUpdateTransaction } from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { Transaction, TransactionType } from '@/lib/types'
import { transactionCreateSchema, type TransactionCreateInput } from '@/lib/validation'

interface Props {
  open: boolean
  onClose: () => void
  /** Mês aberto na tela; define a data padrão quando não é o mês atual. */
  month: MonthKey
  editing?: Transaction | null
}

interface FormState {
  type: TransactionType
  amount: string
  description: string
  category: string
  occurred_on: string
  source: Source
  target: Source
  invoice_month: string
  payment_method: PaymentMethod
}

const TYPE_LABELS: Record<TransactionType, string> = { expense: '💸 Gasto', income: '💰 Entrada', transfer: '🔁 Transferência' }
const ACCOUNT_METHODS = PAYMENT_METHODS.filter((m) => m !== 'credito')

function defaultDate(month: MonthKey): string {
  const today = todayLocal()
  return monthKey(today) === month ? today : monthStart(month)
}

function fromTransaction(t: Transaction): FormState {
  const isTransfer = t.type === 'transfer'
  return {
    type: t.type,
    amount: formatCentsForInput(t.amount_cents),
    description: t.description,
    category: t.category,
    occurred_on: t.occurred_on,
    source: t.account_id ? { kind: 'account', id: t.account_id } : t.card_id ? { kind: 'card', id: t.card_id } : null,
    target: isTransfer
      ? t.transfer_account_id
        ? { kind: 'account', id: t.transfer_account_id }
        : t.card_id
          ? { kind: 'card', id: t.card_id }
          : null
      : null,
    invoice_month: t.invoice_month ?? '',
    payment_method: (t.payment_method && t.payment_method !== 'credito' ? t.payment_method : 'pix') as PaymentMethod,
  }
}

export default function TransactionForm({ open, onClose, month, editing }: Props) {
  const ids = useId()
  const id = (name: string) => `${ids}-${name}`
  const accounts = useAccounts()
  const cards = useCards()
  const create = useCreateTransaction()
  const update = useUpdateTransaction()
  const toast = useUI((s) => s.toast)

  const blank = (): FormState => ({
    type: 'expense', amount: '', description: '', category: 'alimentação', occurred_on: defaultDate(month),
    source: null, target: null, invoice_month: '', payment_method: 'pix',
  })
  const [form, setForm] = useState<FormState>(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setErrors({})
    setForm(editing ? fromTransaction(editing) : blank())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id])

  // Primeira conta como padrão para não exigir um toque a mais.
  useEffect(() => {
    if (!open || editing || form.source) return
    const first = accounts.data?.find((a) => !a.archived)
    if (first) setForm((f) => ({ ...f, source: { kind: 'account', id: first.id } }))
  }, [open, editing, form.source, accounts.data])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }))

  const targetCard = form.type === 'transfer' && form.target?.kind === 'card'
    ? cards.data?.find((c) => c.id === form.target?.id)
    : undefined
  const invoiceOptions = useMemo(
    () => (targetCard?.invoices ?? []).filter((i) => i.status !== 'paga' || i.invoice_month === form.invoice_month),
    [targetCard, form.invoice_month],
  )
  useEffect(() => {
    if (!targetCard || form.invoice_month) return
    const pick = [...invoiceOptions].reverse().find((i) => i.status === 'vencida' || i.status === 'fechada') ?? targetCard.open_invoice
    if (pick) setForm((f) => ({ ...f, invoice_month: pick.invoice_month }))
  }, [targetCard, invoiceOptions, form.invoice_month])

  const categories = form.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  const usesCard = form.source?.kind === 'card'
  const busy = create.isPending || update.isPending
  const noAccounts = accounts.isSuccess && accounts.data.filter((a) => !a.archived).length === 0

  const submit = async () => {
    const cents = parseBRL(form.amount)
    const payload: TransactionCreateInput = {
      type: form.type,
      amount_cents: cents ?? Number.NaN,
      description: form.description.trim(),
      category: form.type === 'transfer' ? undefined : (form.category as TransactionCreateInput['category']),
      occurred_on: form.occurred_on,
      account_id: form.source?.kind === 'account' ? form.source.id : null,
      card_id:
        form.type === 'transfer'
          ? (form.target?.kind === 'card' ? form.target.id : null)
          : (form.source?.kind === 'card' ? form.source.id : null),
      transfer_account_id: form.type === 'transfer' && form.target?.kind === 'account' ? form.target.id : null,
      invoice_month: form.type === 'transfer' && form.target?.kind === 'card' ? form.invoice_month || null : null,
      payment_method: form.type === 'transfer' ? 'transferencia' : usesCard ? 'credito' : form.payment_method,
    }
    const result = transactionCreateSchema.safeParse(payload)
    if (!result.success) {
      const next: Record<string, string> = {}
      for (const issue of result.error.issues) next[String(issue.path[0] ?? '_')] ??= issue.message
      if (cents === null) next.amount_cents = 'Informe um valor válido, por exemplo 1.234,56'
      if (form.type !== 'transfer' && !form.source) next.account_id = 'Escolha uma conta ou um cartão'
      setErrors(next)
      return
    }
    setErrors({})
    try {
      if (editing) await update.mutateAsync({ id: editing.id, input: result.data })
      else {
        // Fecha na hora (atualização otimista); erros voltam como aviso.
        onClose()
        const created = await create.mutateAsync(result.data)
        if (isPendingTransaction(created)) {
          toast('Sem internet: o lançamento fica salvo no aparelho e é enviado quando a conexão voltar.', 'info')
          return
        }
      }
      toast(editing ? 'Lançamento atualizado.' : 'Lançamento registrado.')
      if (editing) onClose()
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields)
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Editar lançamento' : 'Novo lançamento'}
      footer={
        <button type="button" className="btn-primary w-full py-3 text-base" onClick={submit} disabled={busy || noAccounts}>
          {busy ? 'Salvando…' : editing ? 'Salvar alterações' : 'Confirmar lançamento'}
        </button>
      }
    >
      {noAccounts && (
        <p role="alert" className="text-sm rounded-xl p-3" style={{ background: 'rgba(245,158,11,0.1)', color: '#fbbf24' }}>
          Cadastre uma conta em Bancos antes de lançar gastos.
        </p>
      )}

      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl" style={{ background: 'var(--bg-card2)' }} role="radiogroup" aria-label="Tipo">
        {(['expense', 'income', 'transfer'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={form.type === t}
            disabled={!!editing?.bill_occurrence_id || !!editing?.income_occurrence_id}
            onClick={() => setForm((f) => ({ ...f, type: t, category: t === 'income' ? 'receita' : 'alimentação', target: null }))}
            className="py-2.5 rounded-lg text-xs font-semibold"
            style={{
              background: form.type === t ? (t === 'income' ? '#047857' : t === 'expense' ? '#dc2626' : '#0369a1') : 'transparent',
              color: form.type === t ? 'white' : 'var(--text-secondary)',
            }}
          >
            {TYPE_LABELS[t]}
          </button>
        ))}
      </div>

      <Field label="Valor" htmlFor={id('amount')} error={errors.amount_cents}>
        <input
          id={id('amount')}
          className="fin-input font-bold"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={form.amount}
          aria-invalid={!!errors.amount_cents || undefined}
          onChange={(e) => set('amount', e.target.value.replace(/[^0-9,.]/g, ''))}
        />
      </Field>

      <Field
        label={form.type === 'transfer' ? 'De (conta de origem)' : form.type === 'income' ? 'Entrou em' : 'Conta ou cartão'}
        htmlFor={id('source')}
        error={errors.account_id ?? errors.card_id}
      >
        <SourceSelect
          id={id('source')}
          value={form.source}
          onChange={(s) => set('source', s)}
          accounts={accounts.data ?? []}
          cards={cards.data ?? []}
          allowCards={form.type !== 'transfer'}
          invalid={!!(errors.account_id ?? errors.card_id)}
        />
      </Field>

      {form.type === 'transfer' && (
        <>
          <Field label="Para (conta ou fatura do cartão)" htmlFor={id('target')} error={errors.transfer_account_id}>
            <SourceSelect
              id={id('target')}
              value={form.target}
              onChange={(s) => setForm((f) => ({ ...f, target: s, invoice_month: '' }))}
              accounts={(accounts.data ?? []).filter((a) => a.id !== form.source?.id)}
              cards={cards.data ?? []}
              placeholder="Escolha o destino"
              invalid={!!errors.transfer_account_id}
            />
          </Field>
          {targetCard && (
            <Field label="Fatura paga" htmlFor={id('invoice')} error={errors.invoice_month}>
              <select id={id('invoice')} className="fin-select" value={form.invoice_month} onChange={(e) => set('invoice_month', e.target.value)}>
                {invoiceOptions.map((i) => (
                  <option key={i.invoice_month} value={i.invoice_month}>
                    {monthLabel(i.invoice_month)} · {i.status} · falta {formatBRL(i.remaining_cents)}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </>
      )}

      <Field label="Data" htmlFor={id('date')} error={errors.occurred_on}>
        <input
          id={id('date')}
          type="date"
          className="fin-input"
          value={form.occurred_on}
          onChange={(e) => set('occurred_on', e.target.value)}
          aria-invalid={!!errors.occurred_on || undefined}
          required
        />
      </Field>

      <Field label={form.type === 'transfer' ? 'Descrição (opcional)' : 'Descrição'} htmlFor={id('description')} error={errors.description}>
        <input
          id={id('description')}
          className="fin-input"
          maxLength={120}
          placeholder={form.type === 'transfer' ? 'Ex: Reserva de emergência' : 'Ex: Almoço, Uber, Mercado…'}
          value={form.description}
          onChange={(e) => set('description', e.target.value)}
          aria-invalid={!!errors.description || undefined}
        />
      </Field>

      {form.type !== 'transfer' && (
        <fieldset>
          <legend className="field-label">Categoria</legend>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={form.category === c}
                onClick={() => set('category', c)}
                className="p-2 rounded-xl text-xs flex flex-col items-center gap-1 min-h-[52px]"
                style={{
                  background: form.category === c ? CATEGORY_COLORS[c] + '33' : 'var(--bg-card2)',
                  border: `1px solid ${form.category === c ? CATEGORY_COLORS[c] : 'var(--border)'}`,
                  color: form.category === c ? CATEGORY_COLORS[c] : 'var(--text-secondary)',
                }}
              >
                <span className="text-base" aria-hidden>{CATEGORY_ICONS[c]}</span>
                <span>{c}</span>
              </button>
            ))}
          </div>
          {errors.category && <p role="alert" className="field-error">{errors.category}</p>}
        </fieldset>
      )}

      {form.type === 'expense' && !usesCard && (
        <fieldset>
          <legend className="field-label">Forma de pagamento</legend>
          <div className="grid grid-cols-3 gap-2">
            {ACCOUNT_METHODS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={form.payment_method === m}
                onClick={() => set('payment_method', m)}
                className="chip"
              >
                {PAYMENT_METHOD_LABELS[m]}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {usesCard && form.type === 'expense' && (
        <p className="field-hint">Compra no crédito: entra na fatura calculada pelo dia de fechamento do cartão.</p>
      )}
    </Modal>
  )
}
