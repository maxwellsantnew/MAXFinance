import Link from 'next/link'
import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, FileDown, Inbox, Plus, Search } from 'lucide-react'
import { useSelectedMonth } from '@/hooks/useSelectedMonth'
import { ALL_CATEGORIES, SYSTEM_CATEGORIES } from '@/lib/categories'
import { addDays, formatLongDate, monthLabel, todayLocal, type ISODate } from '@/lib/dates'
import { useAccounts, useCards, useMoney, useMonth, useTransactions } from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { Transaction } from '@/lib/types'
import DebtPaymentDialog from './DebtPaymentDialog'
import DeleteTransactionDialog from './DeleteTransactionDialog'
import TransactionForm from './TransactionForm'
import TransactionRow from './TransactionRow'

type TypeFilter = 'all' | 'expense' | 'income' | 'transfer'
const TYPE_FILTERS: Array<[TypeFilter, string]> = [
  ['all', 'Tudo'], ['expense', 'Gastos'], ['income', 'Entradas'], ['transfer', 'Transferências'],
]

/** Ajuste, fatura e transferência são do app: para achar, há o filtro de tipo e a busca. */
const CATEGORIES = ALL_CATEGORIES.filter((c) => !(SYSTEM_CATEGORIES as readonly string[]).includes(c))

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/** A lista já vem em ordem de data: só junta o que é do mesmo dia. */
function byDay(items: Transaction[]): Array<[ISODate, Transaction[]]> {
  const days = new Map<ISODate, Transaction[]>()
  for (const t of items) days.set(t.occurred_on, [...(days.get(t.occurred_on) ?? []), t])
  return [...days]
}

function dayTitle(day: ISODate): string {
  const today = todayLocal()
  const prefix = day === today ? 'Hoje, ' : day === addDays(today, -1) ? 'Ontem, ' : ''
  const label = prefix ? formatLongDate(day).split(', ')[1] : formatLongDate(day)
  return `${prefix}${label}`
}

export default function TransactionsView() {
  const ids = useId()
  const [month] = useSelectedMonth()
  const [type, setType] = useState<TypeFilter>('all')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const q = useDebounced(search.trim())
  const { newTransactionOpen, setNewTransactionOpen } = useUI()
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [copyOf, setCopyOf] = useState<Transaction | null>(null)
  const [toDelete, setToDelete] = useState<Transaction | null>(null)

  useEffect(() => setPage(1), [month, type, category, q])

  const list = useTransactions({ mes: month, page, q: q || undefined, type: type === 'all' ? undefined : type, category: category || undefined })
  const summary = useMonth(month).data?.summary
  const accounts = useAccounts().data
  const cards = useCards().data
  const money = useMoney()
  const names = useMemo(() => new Map([...(accounts ?? []), ...(cards ?? [])].map((s) => [s.id, s.name])), [accounts, cards])

  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1
  const filtered = !!q || type !== 'all' || !!category

  // Excluir ou passar de filtro pode deixar a página atual vazia.
  useEffect(() => { if (page > totalPages) setPage(totalPages) }, [page, totalPages])

  const closeNew = useCallback(() => { setNewTransactionOpen(false); setCopyOf(null) }, [setNewTransactionOpen])
  const closeEdit = useCallback(() => setEditing(null), [])
  const closeDelete = useCallback(() => setToDelete(null), [])
  const askDelete = (t: Transaction) => { setEditing(null); setToDelete(t) }
  const repeat = (t: Transaction) => { setEditing(null); setCopyOf(t) }

  return (
    <div className="page">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">Lançamentos</h1>
          <p className="text-xs mt-0.5 text-muted">{monthLabel(month, 'long')}</p>
        </div>
        <button type="button" className="btn-primary tight flex items-center gap-1.5" onClick={() => setNewTransactionOpen(true)}>
          <Plus size={16} aria-hidden /> Novo
        </button>
      </div>

      <dl className="glass rounded-2xl grid grid-cols-2 stat-pair">
        <div>
          <dt>Entradas</dt>
          <dd className="text-positive">{summary ? money(summary.income_cents) : '…'}</dd>
        </div>
        <div>
          <dt>Gastos</dt>
          <dd>{summary ? money(summary.expense_cents + summary.card_spending_cents) : '…'}</dd>
          {summary && summary.card_spending_cents > 0 && <dd className="stat-note">com {money(summary.card_spending_cents)} no cartão</dd>}
        </div>
      </dl>

      <div className="space-y-2" role="search">
        <div className="relative">
          <label htmlFor={`${ids}-q`} className="sr-only">Buscar por descrição</label>
          <Search size={16} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input id={`${ids}-q`} type="search" className="fin-input" style={{ paddingLeft: 38 }} placeholder="Buscar por descrição" value={search}
            maxLength={60} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select className="fin-select compact" aria-label="Filtrar por tipo" value={type} onChange={(e) => setType(e.target.value as TypeFilter)}>
            {TYPE_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select className="fin-select compact" aria-label="Filtrar por categoria" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Categorias</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>

      {list.isPending && <div className="shimmer rounded-2xl h-24" role="status" aria-label="Carregando" />}
      {list.data?.items.length === 0 && (
        <div className="empty">
          <Inbox size={32} aria-hidden />
          <p className="font-semibold">{filtered ? 'Nada encontrado' : 'Nenhum lançamento neste mês'}</p>
          <p className="text-sm text-muted">{filtered ? 'Tente outra palavra ou tire os filtros.' : 'Registre um gasto, ou importe o extrato do banco para começar.'}</p>
        </div>
      )}
      {byDay(list.data?.items ?? []).map(([day, items]) => (
        <section key={day} aria-label={formatLongDate(day)}>
          <h2 className="day-title">{dayTitle(day)}</h2>
          <ul className="glass rounded-2xl list">
            {items.map((t) => <TransactionRow key={t.id} transaction={t} names={names} money={money} onOpen={setEditing} />)}
          </ul>
        </section>
      ))}

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3" aria-label="Páginas">
          <button type="button" className="icon-btn" onClick={() => setPage((p) => p - 1)} disabled={page <= 1} aria-label="Página anterior">
            <ChevronLeft size={16} aria-hidden />
          </button>
          <span className="text-sm text-soft">Página {page} de {totalPages}</span>
          <button type="button" className="icon-btn" onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages} aria-label="Próxima página">
            <ChevronRight size={16} aria-hidden />
          </button>
        </nav>
      )}

      <Link href="/importar" className="btn-ghost w-full flex items-center justify-center gap-2">
        <FileDown size={16} aria-hidden /> Importar extrato do banco
      </Link>

      <TransactionForm open={newTransactionOpen || !!copyOf} onClose={closeNew} month={month} copyOf={copyOf} />
      <TransactionForm open={!!editing && !editing.debt_id} onClose={closeEdit} month={month} editing={editing}
        onRepeat={editing && editing.category !== 'ajuste' ? repeat : undefined} onDelete={askDelete} />
      <DebtPaymentDialog payment={editing?.debt_id ? editing : null} money={money} onClose={closeEdit} onDelete={askDelete} />
      <DeleteTransactionDialog target={toDelete} onClose={closeDelete} />
    </div>
  )
}
