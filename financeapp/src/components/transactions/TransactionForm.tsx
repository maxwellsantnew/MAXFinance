import Link from 'next/link'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Copy, Info, Trash2 } from 'lucide-react'
import { groupInvoices, invoiceState, invoiceToPay } from '@/components/banks/invoices'
import RadioGroup from '@/components/settings/RadioGroup'
import Switch from '@/components/settings/Switch'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import SourceSelect, { type Source } from '@/components/ui/SourceSelect'
import { AppError, errorMessage } from '@/lib/errors'
import {
  EXPENSE_CATEGORIES, INCOME_CATEGORIES, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type Category, type PaymentMethod,
} from '@/lib/categories'
import { formatDateBR, isValidISODate, monthKey, monthLabel, monthStart, todayLocal, type MonthKey } from '@/lib/dates'
import { invoiceMonthFor, type InvoiceSummary } from '@/lib/invoice'
import { formatCentsForInput, parseBRL } from '@/lib/money'
import * as ledger from '@/lib/engine/ledger'
import type { VaultData } from '@/lib/engine/schema'
import { useAccounts, useCards, useChange, useCreateInstallments, useCreateTransaction, useMoney, usePendingMatch } from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { Transaction, TransactionType } from '@/lib/types'
import { installmentCreateSchema, MAX_INSTALLMENTS, transactionCreateSchema, type TransactionCreateInput } from '@/lib/validation'
import { useVaultState } from '@/lib/vault/client'
import CategoryPicker from './CategoryPicker'
import InstallmentFields from './InstallmentFields'
import { countOf, dayInInvoice, SINGLE, totalOf, type InstallmentChoice } from './installments'
import { indexHistory, suggest, type Suggestion } from './suggest'

interface Props {
  open: boolean
  onClose: () => void
  /** Mês aberto na tela; define a data padrão quando não é o mês atual. */
  month: MonthKey
  editing?: Transaction | null
  /** "Repetir": lançamento novo já preenchido com os dados deste, com a data de hoje. */
  copyOf?: Transaction | null
  onRepeat?: (t: Transaction) => void
  onDelete?: (t: Transaction) => void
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
  installments: InstallmentChoice
  /** Ao editar uma parcela: levar nome e categoria para todas. */
  allInstallments: boolean
}

const TYPES = ['expense', 'income', 'transfer'] as const
const TYPE_INFO = {
  expense: { label: 'Gasto', icon: ArrowUpRight },
  income: { label: 'Entrada', icon: ArrowDownLeft },
  transfer: { label: 'Transferência', icon: ArrowLeftRight },
}
const ACCOUNT_METHODS = PAYMENT_METHODS.filter((m) => m !== 'credito')

function defaultDate(month: MonthKey): string {
  const today = todayLocal()
  return monthKey(today) === month ? today : monthStart(month)
}

function fromTransaction(t: Transaction): FormState {
  const target: Source = t.type !== 'transfer' ? null
    : t.transfer_account_id ? { kind: 'account', id: t.transfer_account_id }
      : t.card_id ? { kind: 'card', id: t.card_id } : null
  return {
    type: t.type,
    amount: formatCentsForInput(t.amount_cents),
    description: t.description,
    category: t.category,
    occurred_on: t.occurred_on,
    source: t.account_id ? { kind: 'account', id: t.account_id } : t.card_id ? { kind: 'card', id: t.card_id } : null,
    target,
    invoice_month: t.invoice_month ?? '',
    payment_method: t.payment_method && t.payment_method !== 'credito' ? t.payment_method : 'pix',
    installments: SINGLE,
    allInstallments: false,
  }
}

/** Uma compra parcelada repetida começa de novo na primeira parcela. */
const repeated = (t: Transaction): FormState => ({
  ...fromTransaction(t), occurred_on: todayLocal(), invoice_month: '',
  installments: t.installment_total ? { ...SINGLE, count: String(t.installment_total), custom: t.installment_total > 48, per: 'each' } : SINGLE,
})

interface EditVars { id: string; input: unknown; all: boolean }
/** Grava a parcela e, se pedido, nome e categoria de todas, em uma vez só. */
const saveEdit = (d: VaultData, { id, input, all }: EditVars) => {
  const row = ledger.updateTransaction(d, id, input)
  if (all && row.installment_group) ledger.updateInstallments(d, row.installment_group, { description: row.description, category: row.category })
}

/** Escolhe a fatura e já escreve o que falta pagar nela, se o campo estiver em branco. */
const fillInvoice = (form: FormState, invoice: InvoiceSummary): FormState => ({
  ...form, invoice_month: invoice.invoice_month,
  amount: form.amount.trim() === '' && invoice.remaining_cents > 0 ? formatCentsForInput(invoice.remaining_cents) : form.amount,
})

export default function TransactionForm({ open, onClose, month, editing, copyOf, onRepeat, onDelete }: Props) {
  const ids = useId()
  const id = (name: string) => `${ids}-${name}`
  const accounts = useAccounts().data
  const cards = useCards().data
  const rows = useVaultState().data?.transactions
  const create = useCreateTransaction()
  const createInstallments = useCreateInstallments()
  const update = useChange(saveEdit)
  const money = useMoney()
  const toast = useUI((s) => s.toast)

  const blank = (): FormState => ({
    type: 'expense', amount: '', description: '', category: '', occurred_on: defaultDate(month), source: null, target: null,
    invoice_month: '', payment_method: 'pix', installments: SINGLE, allInstallments: false,
  })
  const [form, setForm] = useState<FormState>(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  /** O que a pessoa escolheu à mão: a sugestão nunca mexe. */
  const chosen = useRef(new Set<'category' | 'source' | 'payment_method'>())
  const formRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setSuggestion(null)
    chosen.current = new Set(copyOf ? ['category', 'source', 'payment_method'] : [])
    setForm(editing ? fromTransaction(editing) : copyOf ? repeated(copyOf) : blank())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id, copyOf?.id])

  const usable = useMemo(() => new Set([...(accounts ?? []), ...(cards ?? [])].filter((s) => !s.archived).map((s) => s.id)), [accounts, cards])
  const firstAccount = accounts?.find((a) => !a.archived)
  const noSources = !!accounts && !!cards && usable.size === 0

  // Primeira conta como padrão para não exigir um toque a mais.
  useEffect(() => {
    if (!open || editing || form.source || !firstAccount) return
    setForm((f) => ({ ...f, source: { kind: 'account', id: firstAccount.id } }))
  }, [open, editing, form.source, firstAccount])

  // Sugestão pelo histórico enquanto a pessoa escreve a descrição.
  const assist = open && !editing && !copyOf && form.type !== 'transfer'
  const history = useMemo(() => (assist && rows ? indexHistory(rows) : null), [assist, rows])
  useEffect(() => {
    if (!history || form.type === 'transfer') return
    const { type, description } = form
    const timer = setTimeout(() => {
      const found = suggest(history, description, type)
      const source = found?.source && usable.has(found.source.id) ? found.source : null
      setSuggestion(found)
      setForm((f) => (f.type !== type ? f : {
        ...f,
        category: chosen.current.has('category') ? f.category : (found?.category ?? (type === 'income' ? 'receita' : '')),
        source: chosen.current.has('source') || !source ? f.source : source,
        payment_method: chosen.current.has('payment_method') || !found?.payment_method || found.payment_method === 'credito' ? f.payment_method : found.payment_method,
      }))
    }, 250)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, form.description, form.type, usable])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }))
  const choose = <K extends 'category' | 'source' | 'payment_method'>(key: K, value: FormState[K]) => {
    chosen.current.add(key)
    set(key, value)
  }
  const changeType = (type: TransactionType) => {
    chosen.current.delete('category')
    setForm((f) => ({
      ...f, type, category: type === 'income' ? 'receita' : '', target: null,
      source: type === 'transfer' && f.source?.kind === 'card' ? null : f.source,
    }))
  }

  const targetCard = form.type === 'transfer' && form.target?.kind === 'card' ? cards?.find((c) => c.id === form.target?.id) : undefined
  const invoiceOptions = useMemo(() => {
    if (!targetCard) return []
    const { unpaid, paid } = groupInvoices(targetCard)
    return [...paid.filter((i) => i.invoice_month === form.invoice_month), ...unpaid]
  }, [targetCard, form.invoice_month])
  /** Tira o valor que o app escreveu para a fatura anterior; o que a pessoa digitou fica. */
  const withoutFilled = (f: FormState): FormState => {
    const invoice = editing ? undefined : invoiceOptions.find((i) => i.invoice_month === f.invoice_month)
    return invoice && f.amount === formatCentsForInput(invoice.remaining_cents) ? { ...f, amount: '' } : f
  }
  useEffect(() => {
    if (!targetCard || form.invoice_month) return
    const pick = invoiceToPay(targetCard)
    if (pick) setForm((f) => fillInvoice(f, pick))
  }, [targetCard, form.invoice_month])

  const sourceCard = form.type === 'expense' && form.source?.kind === 'card' ? cards?.find((c) => c.id === form.source?.id) : undefined
  const canSplit = !editing && !!sourceCard
  const cents = parseBRL(form.amount)
  const count = canSplit ? countOf(form.installments) : 1
  const split = canSplit && (form.installments.custom || (count ?? 0) > 1)
  const inProgress = split && form.installments.ongoing
  const busy = create.isPending || update.isPending || createInstallments.isPending
  const match = usePendingMatch(
    open && !editing && !split && form.type !== 'transfer' && cents !== null && cents > 0 && isValidISODate(form.occurred_on)
      ? { type: form.type, amount_cents: cents, occurred_on: form.occurred_on } : null,
  ).data
  // O saldo informado ao criar a conta já inclui o que aconteceu antes daquele dia.
  const beforeOpening = accounts?.find((a) => [form.source?.id, form.type === 'transfer' ? form.target?.id : undefined].includes(a.id) && form.occurred_on < a.opening_date)
  const linked = !!(editing?.bill_occurrence_id || editing?.income_occurrence_id)
  const group = editing?.installment_group

  /** Mostra os erros e leva até o primeiro, que pode estar fora da tela. */
  const showErrors = (next: Record<string, string>) => {
    setErrors(next)
    requestAnimationFrame(() => {
      const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
      first?.scrollIntoView({ block: 'center' })
      ;(first?.matches('fieldset') ? first.querySelector<HTMLElement>('button') : first)?.focus({ preventScroll: true })
    })
  }

  /** Confere o formulário e devolve a gravação pronta, ou `null` com os erros na tela. */
  const prepare = (): (() => Promise<string>) | null => {
    const next: Record<string, string> = {}
    if (cents === null) next.amount_cents = 'Informe um valor válido, por exemplo 1.234,56'
    if (count === null) next.installments = `Use um número de 2 a ${MAX_INSTALLMENTS}`
    const collect = (issues: Array<{ path: PropertyKey[]; message: string }>) => {
      for (const issue of issues) next[String(issue.path[0] ?? '_')] ??= issue.message
      if (next.total_cents && count !== null) next.amount_cents ??= next.total_cents
      if (form.type !== 'transfer' && !form.source) next.account_id = 'Escolha uma conta ou um cartão'
      showErrors(next)
      return null
    }
    if (split && sourceCard) {
      const check = installmentCreateSchema.safeParse({
        card_id: sourceCard.id, description: form.description.trim(), category: form.category,
        total_cents: cents === null || count === null ? Number.NaN : totalOf(form.installments, cents, count), installments: count ?? Number.NaN,
        first_number: inProgress ? form.installments.next : 1,
        occurred_on: inProgress && form.installments.invoice ? dayInInvoice(sourceCard, form.installments.invoice) : form.occurred_on,
      })
      if (!check.success) return collect(check.error.issues)
      return async () => {
        const made = await createInstallments.mutateAsync(check.data)
        return made.length === 1 ? 'Parcela registrada.' : `Compra registrada em ${made.length} parcelas.`
      }
    }
    const transfer = form.type === 'transfer'
    const check = transactionCreateSchema.safeParse({
      type: form.type,
      amount_cents: cents ?? Number.NaN,
      description: form.description.trim(),
      category: transfer ? undefined : form.category || undefined,
      occurred_on: form.occurred_on,
      account_id: form.source?.kind === 'account' ? form.source.id : null,
      card_id: (transfer ? form.target : form.source)?.kind === 'card' ? (transfer ? form.target : form.source)?.id : null,
      transfer_account_id: transfer && form.target?.kind === 'account' ? form.target.id : null,
      invoice_month: transfer && form.target?.kind === 'card' ? form.invoice_month || null : null,
      payment_method: transfer ? 'transferencia' : form.source?.kind === 'card' ? 'credito' : form.payment_method,
    })
    if (!check.success) return collect(check.error.issues)
    const input: TransactionCreateInput = check.data
    if (!editing) return async () => { await create.mutateAsync(input); return 'Lançamento registrado.' }
    return async () => {
      await update.mutateAsync({ id: editing.id, input, all: form.allInstallments })
      return form.allInstallments ? 'Parcela atualizada. Nome e categoria mudaram em todas.' : 'Lançamento atualizado.'
    }
  }

  const submit = async () => {
    const save = prepare()
    if (!save) return
    setErrors({})
    try {
      toast(await save())
      onClose()
    } catch (e) {
      if (e instanceof AppError && e.fields) showErrors({ ...e.fields, ...(e.fields.total_cents ? { amount_cents: e.fields.total_cents } : {}) })
      toast(errorMessage(e), 'error')
    }
  }

  const purchaseInvoice = sourceCard && !group && isValidISODate(form.occurred_on) ? invoiceMonthFor(form.occurred_on, sourceCard) : null
  /** Conta arquivada continua na lista quando é a do lançamento que está sendo editado. */
  const reachable = <T extends { id: string; archived: boolean }>(list: T[] = []) => list.map((s) => (s.id === editing?.account_id || s.id === editing?.card_id ? { ...s, archived: false } : s))
  const isAdjustment = editing?.category === 'ajuste'
  const categories: readonly Category[] = form.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  const suggested = !!suggestion && !chosen.current.has('category') && form.category === suggestion.category
  const saveLabel = editing ? 'Salvar alterações' : split && count ? 'Registrar compra parcelada' : 'Registrar lançamento'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Editar lançamento' : copyOf ? 'Repetir lançamento' : 'Novo lançamento'}
      footer={
        <div className="space-y-2">
          <button type="button" className="btn-primary w-full" onClick={submit} disabled={busy || noSources}>
            {busy ? 'Salvando…' : saveLabel}
          </button>
          {editing && (onRepeat || onDelete) && (
            <div className="grid grid-cols-2 gap-2">
              {onRepeat && (
                <button type="button" className="btn-ghost tight flex items-center justify-center gap-2" onClick={() => onRepeat(editing)}>
                  <Copy size={16} aria-hidden /> Repetir hoje
                </button>
              )}
              {onDelete && (
                <button type="button" className="btn-ghost tight is-danger flex items-center justify-center gap-2" onClick={() => onDelete(editing)}>
                  <Trash2 size={16} aria-hidden /> Excluir
                </button>
              )}
            </div>
          )}
        </div>
      }
    >
      <div ref={formRef} className="space-y-4">
        {noSources && (
          <p role="alert" className="note note-warning">
            <Info size={16} aria-hidden />
            <span>Você ainda não cadastrou de onde sai o dinheiro. <Link href="/bancos" className="text-link" onClick={onClose}>Cadastrar conta ou cartão</Link></span>
          </p>
        )}
        {group && (
          <div className="note">
            <Info size={16} aria-hidden />
            <span>Esta é a parcela {editing.installment_number} de {editing.installment_total}. Valor e data mudam só nela.</span>
          </div>
        )}
        {linked && (
          <p className="note">
            <Info size={16} aria-hidden />
            <span>{editing?.bill_occurrence_id ? 'Pagamento de uma conta fixa' : 'Recebimento de uma renda fixa'}. O que você mudar aqui vale só para este mês.</span>
          </p>
        )}

        {!isAdjustment && (
          <RadioGroup label="Tipo de lançamento" value={form.type} options={TYPES} onChange={changeType} disabled={linked || !!group}>
            {(type) => {
              const { label, icon: Icon } = TYPE_INFO[type]
              return <><Icon size={18} aria-hidden /><span>{label}</span></>
            }}
          </RadioGroup>
        )}

        <Field label={split ? (form.installments.per === 'each' ? 'Valor de cada parcela' : 'Valor total da compra') : 'Valor'} htmlFor={id('amount')} error={errors.amount_cents}>
          <input id={id('amount')} className="fin-input font-bold text-lg" inputMode="decimal" autoComplete="off" placeholder="0,00" value={form.amount}
            aria-invalid={!!errors.amount_cents || undefined} aria-describedby={errors.amount_cents ? `${id('amount')}-error` : undefined}
            onChange={(e) => set('amount', e.target.value.replace(/[^0-9,.]/g, ''))} />
        </Field>

        {match && (
          <p className="note note-warning" role="status">
            <Info size={16} aria-hidden />
            <span>
              Parece a {match.kind === 'bill' ? 'conta' : 'renda'} fixa <strong>{match.label}</strong>. Marque como {match.kind === 'bill' ? 'paga' : 'recebida'} em{' '}
              <Link href="/contas" className="text-link" onClick={onClose}>Contas</Link> para não contar duas vezes.
            </span>
          </p>
        )}

        <Field label={form.type === 'transfer' ? 'Descrição (opcional)' : 'Descrição'} htmlFor={id('description')} error={errors.description}>
          <input id={id('description')} className="fin-input" maxLength={120} autoComplete="off" value={form.description}
            placeholder={form.type === 'transfer' ? 'Ex.: reserva de emergência' : form.type === 'income' ? 'Ex.: venda, presente, reembolso' : 'Ex.: mercado, ônibus, farmácia'}
            aria-invalid={!!errors.description || undefined} onChange={(e) => set('description', e.target.value)} />
        </Field>

        {form.type !== 'transfer' && !isAdjustment && (
          <CategoryPicker categories={categories} value={form.category} onChange={(c) => choose('category', c)} error={errors.category}
            hint={suggested ? (suggestion.from === 'historico' ? 'Sugestão pelo seu último lançamento parecido. Toque em outra para trocar.' : 'Sugestão pela descrição. Toque em outra para trocar.') : undefined} />
        )}
        {group && (
          <Switch checked={form.allInstallments} onChange={(all) => set('allInstallments', all)}>
            <span className="block text-sm font-medium">Mudar em todas as parcelas</span>
            <span className="block text-xs text-muted">Vale para o nome e a categoria</span>
          </Switch>
        )}

        <Field
          label={form.type === 'transfer' ? 'De qual conta sai' : form.type === 'income' ? 'Onde entrou' : 'Conta ou cartão'}
          htmlFor={id('source')}
          error={errors.account_id ?? errors.card_id}
          hint={group ? 'Para trocar o cartão, exclua as parcelas e registre a compra de novo.' : undefined}
        >
          {group
            ? <input id={id('source')} className="fin-input" readOnly value={cards?.find((c) => c.id === form.source?.id)?.name ?? 'Cartão'} />
            : (
              <SourceSelect id={id('source')} value={form.source} onChange={(s) => choose('source', s)} accounts={reachable(accounts)} cards={reachable(cards)}
                allowCards={form.type !== 'transfer' && !isAdjustment} invalid={!!(errors.account_id ?? errors.card_id)} />
            )}
        </Field>

        {canSplit && sourceCard && (
          <InstallmentFields id={id} value={form.installments} card={sourceCard} cents={cents} money={money} errors={errors}
            onChange={(patch) => setForm((f) => ({ ...f, installments: { ...f.installments, ...patch } }))} />
        )}

        {form.type === 'transfer' && (
          <>
            <Field label="Para onde vai (conta ou fatura do cartão)" htmlFor={id('target')} error={errors.transfer_account_id}>
              <SourceSelect id={id('target')} value={form.target} onChange={(s) => setForm((f) => ({ ...withoutFilled(f), target: s, invoice_month: '' }))}
                accounts={(accounts ?? []).filter((a) => a.id !== form.source?.id)} cards={cards ?? []} placeholder="Escolha o destino" invalid={!!errors.transfer_account_id} />
            </Field>
            {targetCard && (
              <Field label="Qual fatura" htmlFor={id('invoice')} error={errors.invoice_month}>
                <select id={id('invoice')} className="fin-select" value={form.invoice_month} onChange={(e) => {
                  const next = invoiceOptions.find((i) => i.invoice_month === e.target.value)
                  if (next) setForm((f) => fillInvoice(withoutFilled(f), next))
                }}>
                  {invoiceOptions.map((i) => (
                    <option key={i.invoice_month} value={i.invoice_month}>{monthLabel(i.invoice_month)}, {targetCard && invoiceState(i, targetCard)}, falta {money(i.remaining_cents)}</option>
                  ))}
                </select>
              </Field>
            )}
          </>
        )}

        {!inProgress && (
          <Field label={split ? 'Data da compra' : 'Data'} htmlFor={id('date')} error={errors.occurred_on}
            hint={purchaseInvoice ? `${split ? 'A primeira parcela entra' : 'Entra'} na fatura de ${monthLabel(purchaseInvoice, 'long')}.` : undefined}>
            <input id={id('date')} type="date" className="fin-input" value={form.occurred_on} required aria-invalid={!!errors.occurred_on || undefined}
              onChange={(e) => set('occurred_on', e.target.value)} />
          </Field>
        )}

        {beforeOpening && isValidISODate(form.occurred_on) && (
          <p className="note" role="status">
            <Info size={16} aria-hidden />
            <span>Esta data é antes de {formatDateBR(beforeOpening.opening_date)}, o dia do saldo que você informou em {beforeOpening.name}. Entra na lista, mas o saldo não muda.</span>
          </p>
        )}

        {form.type === 'expense' && form.source?.kind !== 'card' && !isAdjustment && (
          <fieldset>
            <legend className="field-label">Como você pagou</legend>
            <div className="flex flex-wrap gap-2">
              {ACCOUNT_METHODS.map((m) => (
                <button key={m} type="button" className="chip" aria-pressed={form.payment_method === m} onClick={() => choose('payment_method', m)}>
                  {PAYMENT_METHOD_LABELS[m]}
                </button>
              ))}
            </div>
          </fieldset>
        )}
      </div>
    </Modal>
  )
}
