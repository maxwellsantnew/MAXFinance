import { useEffect, useId, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Search, Trash2 } from 'lucide-react'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useSelectedMonth } from '@/hooks/useSelectedMonth'
import { errorMessage } from '@/lib/api/client'
import { CATEGORY_COLORS, CATEGORY_ICONS, EXPENSE_CATEGORIES, PAYMENT_METHOD_LABELS } from '@/lib/categories'
import { formatDateBR, monthLabel } from '@/lib/dates'
import { formatBRL } from '@/lib/money'
import { isPendingTransaction, useAccounts, useCards, useDeleteTransaction, useMonth, useTransactions } from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { Transaction } from '@/lib/types'
import TransactionForm from './TransactionForm'

type TypeFilter = 'all' | 'expense' | 'income' | 'transfer'
const TYPE_FILTERS: Array<[TypeFilter, string]> = [
  ['all', 'Todos'], ['expense', 'Gastos'], ['income', 'Entradas'], ['transfer', 'Transferências'],
]

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export default function TransactionsView() {
  const searchId = useId()
  const [month] = useSelectedMonth()
  const [type, setType] = useState<TypeFilter>('all')
  const [category, setCategory] = useState<string>('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const q = useDebounced(search.trim())
  const { newTransactionOpen, setNewTransactionOpen, toast } = useUI()
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [toDelete, setToDelete] = useState<Transaction | null>(null)

  useEffect(() => setPage(1), [month, type, category, q])

  const list = useTransactions({ mes: month, page, q: q || undefined, type: type === 'all' ? undefined : type, category: category || undefined })
  const overview = useMonth(month)
  const accounts = useAccounts()
  const cards = useCards()
  const remove = useDeleteTransaction()

  const names = useMemo(() => {
    const map = new Map<string, string>()
    accounts.data?.forEach((a) => map.set(a.id, a.name))
    cards.data?.forEach((c) => map.set(c.id, `💳 ${c.name}`))
    return map
  }, [accounts.data, cards.data])

  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1
  const s = overview.data?.summary

  const confirmDelete = async () => {
    if (!toDelete) return
    const target = toDelete
    setToDelete(null)
    try {
      await remove.mutateAsync(target.id)
      toast('Lançamento excluído.')
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const sourceLabel = (t: Transaction) => {
    if (t.type === 'transfer') {
      const from = names.get(t.account_id ?? '') ?? 'Conta'
      const to = t.card_id ? names.get(t.card_id) ?? 'Cartão' : names.get(t.transfer_account_id ?? '') ?? 'Conta'
      return `${from} → ${to}`
    }
    return names.get(t.account_id ?? t.card_id ?? '') ?? ''
  }

  return (
    <div className="page">
      <div className="flex items-center justify-between animate-slide-up">
        <div>
          <h1 className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>Lançamentos</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{monthLabel(month, 'long')}</p>
        </div>
        <button type="button" className="btn-primary flex items-center gap-1.5 py-2 px-4" onClick={() => setNewTransactionOpen(true)}>
          <Plus size={16} aria-hidden /> Novo
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="glass rounded-2xl p-3 text-center">
          <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Entradas do mês</p>
          <p className="font-bold text-green-400" style={{ fontFamily: 'var(--font-display)' }}>
            {s ? formatBRL(s.income_cents) : '—'}
          </p>
        </div>
        <div className="glass rounded-2xl p-3 text-center">
          <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Gastos do mês</p>
          <p className="font-bold text-red-400" style={{ fontFamily: 'var(--font-display)' }}>
            {s ? formatBRL(s.expense_cents + s.card_spending_cents) : '—'}
          </p>
          {s && s.card_spending_cents > 0 && (
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {formatBRL(s.card_spending_cents)} no cartão
            </p>
          )}
        </div>
      </div>

      <div className="relative">
        <label htmlFor={searchId} className="sr-only">Buscar por descrição</label>
        <Search size={16} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
        <input
          id={searchId}
          type="search"
          className="fin-input"
          style={{ paddingLeft: 38 }}
          placeholder="Buscar por descrição"
          value={search}
          maxLength={60}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtros">
        {TYPE_FILTERS.map(([value, label]) => (
          <button key={value} type="button" className="chip" aria-pressed={type === value} onClick={() => setType(value)}>
            {label}
          </button>
        ))}
        <span aria-hidden style={{ width: 1, background: 'var(--border)', flexShrink: 0 }} />
        {EXPENSE_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            className="chip"
            aria-pressed={category === c}
            onClick={() => setCategory(category === c ? '' : c)}
          >
            <span aria-hidden>{CATEGORY_ICONS[c]}</span> {c}
          </button>
        ))}
      </div>

      <ul className="space-y-2" aria-busy={list.isFetching}>
        {list.isLoading && <li className="shimmer rounded-xl h-16" aria-label="Carregando" />}
        {list.isError && (
          <li role="alert" className="text-sm text-center py-6 text-red-400">Não foi possível carregar os lançamentos.</li>
        )}
        {list.data?.items.length === 0 && (
          <li className="text-center py-12">
            <div className="text-4xl mb-3" aria-hidden>📭</div>
            <p className="font-semibold">Nenhum lançamento</p>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {q || type !== 'all' || category ? 'Nada encontrado com esses filtros.' : 'Toque em Novo para registrar.'}
            </p>
          </li>
        )}
        {list.data?.items.map((t) => {
          const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '-' : ''
          const color = t.type === 'income' ? 'text-green-400' : t.type === 'expense' ? 'text-red-400' : 'text-sky-400'
          const queued = isPendingTransaction(t)
          const pending = queued || t.id.startsWith('temp-')
          return (
            <li key={t.id} className="glass rounded-xl p-3 flex items-center gap-3" style={{ opacity: pending ? 0.6 : 1 }}>
              <button
                type="button"
                className="flex items-center gap-3 flex-1 min-w-0 text-left"
                onClick={() => !pending && setEditing(t)}
                aria-label={`Editar ${t.description}`}
              >
                <span className="w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0" style={{ background: CATEGORY_COLORS[t.category] + '22' }} aria-hidden>
                  {CATEGORY_ICONS[t.category]}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium truncate">{t.description}</span>
                  <span className="block text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    {formatDateBR(t.occurred_on)} · {sourceLabel(t)}
                    {t.payment_method && t.type === 'expense' && !t.card_id ? ` · ${PAYMENT_METHOD_LABELS[t.payment_method]}` : ''}
                    {t.invoice_month && t.type === 'expense' ? ` · fatura ${monthLabel(t.invoice_month, 'short')}` : ''}
                  </span>
                  {queued && (
                    <span className="block text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Aguardando internet para enviar
                    </span>
                  )}
                </span>
                <span className={`font-bold text-sm flex-shrink-0 whitespace-nowrap ${color}`}>{sign}{formatBRL(t.amount_cents)}</span>
              </button>
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                onClick={() => setToDelete(t)}
                disabled={pending}
                aria-label={`Excluir ${t.description}`}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>

      {list.data && totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3" aria-label="Páginas">
          <button type="button" className="icon-btn" onClick={() => setPage((p) => p - 1)} disabled={page <= 1} aria-label="Página anterior">
            <ChevronLeft size={16} aria-hidden />
          </button>
          <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>Página {page} de {totalPages}</span>
          <button type="button" className="icon-btn" onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages} aria-label="Próxima página">
            <ChevronRight size={16} aria-hidden />
          </button>
        </nav>
      )}

      <TransactionForm open={newTransactionOpen} onClose={() => setNewTransactionOpen(false)} month={month} />
      <TransactionForm open={!!editing} onClose={() => setEditing(null)} month={month} editing={editing} />
      <ConfirmDialog
        open={!!toDelete}
        title="Excluir lançamento?"
        message={
          toDelete?.bill_occurrence_id
            ? `"${toDelete.description}" é o pagamento de uma conta fixa. Ao excluir, a conta volta para pendente.`
            : `"${toDelete?.description}" de ${toDelete ? formatBRL(toDelete.amount_cents) : ''} será excluído. Os saldos serão recalculados.`
        }
        confirmLabel="Excluir"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
