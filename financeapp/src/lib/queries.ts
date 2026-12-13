/**
 * Camada de dados do navegador: React Query sobre as rotas /api.
 * Mutations frequentes (lançar/excluir gasto, pagar conta) usam atualização
 * otimista; depois tudo que depende de saldo é revalidado no servidor.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api } from './api/client'
import { isNativeApp } from './native'
import { enqueue } from './offline/outbox'
import type { MonthKey } from './dates'
import type { CardWithInvoices, MonthOverview } from './server/finance'
import type {
  Account, BillOccurrence, RecurringBill, RecurringIncome, SessionInfo, Transaction, TransactionPage,
} from './types'
import type { TransactionCreateInput } from './validation'

export type { CardWithInvoices, MonthOverview }

export const qk = {
  session: ['session'] as const,
  accounts: ['accounts'] as const,
  cards: ['cards'] as const,
  month: (m: MonthKey) => ['month', m] as const,
  transactions: (params: TransactionFilters) => ['transactions', params] as const,
  recurringBills: ['recurring-bills'] as const,
  recurringIncomes: ['recurring-incomes'] as const,
  analytics: (m: MonthKey) => ['analytics', m] as const,
}

export interface TransactionFilters {
  mes: MonthKey
  fatura?: MonthKey
  page: number
  q?: string
  type?: 'expense' | 'income' | 'transfer'
  category?: string
  account_id?: string
  card_id?: string
}

export interface Analytics {
  month: MonthKey
  trend: Array<{ month: MonthKey; income_cents: number; expense_cents: number }>
  byCategory: Array<{ key: string; cents: number }>
  byDay: Array<{ key: string; cents: number }>
  byPaymentMethod: Array<{ key: string; cents: number }>
}

/** Revalida tudo que depende de saldos e lançamentos. */
export function invalidateFinance(qc: QueryClient) {
  for (const key of ['transactions', 'month', 'accounts', 'cards', 'analytics']) {
    qc.invalidateQueries({ queryKey: [key] })
  }
}

// Leituras --------------------------------------------------------------------------
export const useSession = () =>
  useQuery({
    queryKey: qk.session,
    queryFn: () => api<SessionInfo & { mfaPending: boolean }>('/api/auth/session'),
    staleTime: 60_000,
  })

export const useAccounts = () => useQuery({ queryKey: qk.accounts, queryFn: () => api<Account[]>('/api/accounts') })

export const useCards = () => useQuery({ queryKey: qk.cards, queryFn: () => api<CardWithInvoices[]>('/api/cards') })

export const useMonth = (month: MonthKey, enabled = true) =>
  useQuery({
    queryKey: qk.month(month),
    queryFn: () => api<MonthOverview>(`/api/months/${month}`),
    enabled,
  })

export function useTransactions(filters: TransactionFilters, enabled = true) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== '') params.set(k, String(v))
  return useQuery({
    queryKey: qk.transactions(filters),
    queryFn: () => api<TransactionPage>(`/api/transactions?${params}`),
    placeholderData: (prev) => prev,
    enabled,
  })
}

export const useRecurringBills = () =>
  useQuery({ queryKey: qk.recurringBills, queryFn: () => api<RecurringBill[]>('/api/recurring-bills') })

export const useRecurringIncomes = () =>
  useQuery({ queryKey: qk.recurringIncomes, queryFn: () => api<RecurringIncome[]>('/api/recurring-incomes') })

export const useAnalytics = (month: MonthKey) =>
  useQuery({ queryKey: qk.analytics(month), queryFn: () => api<Analytics>(`/api/analytics?mes=${month}`) })

// Transações -------------------------------------------------------------------------
type PageSnapshot = Array<[readonly unknown[], TransactionPage | undefined]>

function snapshotPages(qc: QueryClient): PageSnapshot {
  return qc.getQueriesData<TransactionPage>({ queryKey: ['transactions'] })
}
function restorePages(qc: QueryClient, snapshot: PageSnapshot | undefined) {
  snapshot?.forEach(([key, data]) => qc.setQueryData(key, data))
}

/** Lançamento criado sem internet: fica na fila do aparelho até a conexão voltar. */
export const isPendingTransaction = (t: Pick<Transaction, 'id'>) => t.id.startsWith('pendente-')

async function createTransaction(qc: QueryClient, input: TransactionCreateInput): Promise<Transaction> {
  const queue = async () => {
    const userId = qc.getQueryData<SessionInfo>(qk.session)?.user.id
    if (!userId) throw new TypeError('offline sem sessão')
    const item = await enqueue(userId, input)
    return { ...optimisticTransaction(input), id: item.id, created_at: item.createdAt }
  }
  // Modo offline só existe no app de celular (veja src/lib/offline/cache.ts).
  if (isNativeApp() && typeof navigator !== 'undefined' && navigator.onLine === false) return queue()
  try {
    return await api<Transaction>('/api/transactions', { method: 'POST', body: input })
  } catch (e) {
    // TypeError = a requisição nem chegou ao servidor (sem rede).
    if (isNativeApp() && e instanceof TypeError) return queue()
    throw e
  }
}

function optimisticTransaction(input: TransactionCreateInput): Transaction {
  return {
    id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type: input.type,
    amount_cents: input.amount_cents,
    description: input.description || (input.type === 'transfer' ? 'Transferência' : ''),
    category: (input.category ?? (input.type === 'transfer' ? 'transferência' : 'outros')) as Transaction['category'],
    occurred_on: input.occurred_on,
    account_id: input.account_id ?? null,
    card_id: input.card_id ?? null,
    transfer_account_id: input.transfer_account_id ?? null,
    invoice_month: input.invoice_month ?? null,
    bill_occurrence_id: null,
    income_occurrence_id: null,
    payment_method: input.payment_method ?? null,
    created_at: new Date().toISOString(),
  }
}

export function useCreateTransaction() {
  const qc = useQueryClient()
  return useMutation({
    // 'always': roda mesmo sem internet, para o app poder guardar o lançamento na fila.
    networkMode: 'always',
    mutationFn: (input: TransactionCreateInput) => createTransaction(qc, input),
    async onMutate(input) {
      await qc.cancelQueries({ queryKey: ['transactions'] })
      const snapshot = snapshotPages(qc)
      const optimistic = optimisticTransaction(input)
      // Mostra na primeira página do mês do lançamento, sem filtros de busca.
      for (const [key, page] of snapshot) {
        const filters = key[1] as TransactionFilters
        if (!page || filters.page !== 1 || filters.q || filters.type || filters.category || filters.fatura) continue
        if (filters.account_id || filters.card_id) continue
        if (!input.occurred_on.startsWith(filters.mes)) continue
        qc.setQueryData<TransactionPage>(key, {
          ...page,
          total: page.total + 1,
          items: [optimistic, ...page.items]
            .sort((a, b) => (a.occurred_on === b.occurred_on ? 0 : a.occurred_on < b.occurred_on ? 1 : -1))
            .slice(0, page.pageSize),
        })
      }
      return { snapshot, tempId: optimistic.id }
    },
    onSuccess(created, _input, ctx) {
      // Na fila: troca o item provisório pelo da fila (com o selo "aguardando envio").
      if (!isPendingTransaction(created) || !ctx) return
      for (const [key, page] of qc.getQueriesData<TransactionPage>({ queryKey: ['transactions'] })) {
        if (!page?.items.some((t) => t.id === ctx.tempId)) continue
        qc.setQueryData<TransactionPage>(key, { ...page, items: page.items.map((t) => (t.id === ctx.tempId ? created : t)) })
      }
    },
    onError: (_e, _v, ctx) => restorePages(qc, ctx?.snapshot),
    onSettled: (created) => {
      // Sem internet não adianta recarregar: os dados voltam quando a fila for enviada.
      if (!created || !isPendingTransaction(created)) invalidateFinance(qc)
    },
  })
}

export function useUpdateTransaction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: TransactionCreateInput }) =>
      api<Transaction>(`/api/transactions/${id}`, { method: 'PATCH', body: input }),
    onSettled: () => invalidateFinance(qc),
  })
}

export function useDeleteTransaction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/api/transactions/${id}`, { method: 'DELETE' }),
    async onMutate(id) {
      await qc.cancelQueries({ queryKey: ['transactions'] })
      const snapshot = snapshotPages(qc)
      for (const [key, page] of snapshot) {
        if (!page?.items.some((t) => t.id === id)) continue
        qc.setQueryData<TransactionPage>(key, { ...page, total: page.total - 1, items: page.items.filter((t) => t.id !== id) })
      }
      return { snapshot }
    },
    onError: (_e, _v, ctx) => restorePages(qc, ctx?.snapshot),
    onSettled: () => invalidateFinance(qc),
  })
}

// Contas fixas do mês ------------------------------------------------------------------
type BillAction = 'pay' | 'unpay' | 'skip' | 'unskip'
const NEXT_STATUS: Record<BillAction, BillOccurrence['status']> = {
  pay: 'paid', unpay: 'pending', skip: 'skipped', unskip: 'pending',
}

export function useBillAction(month: MonthKey) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: BillAction; body?: unknown }) =>
      api(`/api/bills/${id}/${action}`, { method: 'POST', body: body ?? {} }),
    async onMutate({ id, action }) {
      await qc.cancelQueries({ queryKey: qk.month(month) })
      const previous = qc.getQueryData<MonthOverview>(qk.month(month))
      if (previous) {
        qc.setQueryData<MonthOverview>(qk.month(month), {
          ...previous,
          bills: previous.bills.map((b) => (b.id === id ? { ...b, status: NEXT_STATUS[action] } : b)),
        })
      }
      return { previous }
    },
    onError: (_e, _v, ctx) => ctx?.previous && qc.setQueryData(qk.month(month), ctx.previous),
    onSettled: () => invalidateFinance(qc),
  })
}

export function useIncomeAction(month: MonthKey) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'receive' | 'unreceive' | 'skip' | 'unskip'; body?: unknown }) =>
      api(`/api/incomes/${id}/${action}`, { method: 'POST', body: body ?? {} }),
    onSettled: () => {
      invalidateFinance(qc)
      qc.invalidateQueries({ queryKey: qk.month(month) })
    },
  })
}

// Genérico para cadastros simples (contas, cartões, recorrentes) ----------------------
export function useApiMutation<TBody, TResult = unknown>(
  method: 'POST' | 'PATCH' | 'DELETE',
  path: (vars: TBody) => string,
  invalidate: Array<readonly unknown[]> = [],
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: TBody) =>
      api<TResult>(path(vars), {
        method,
        body: method === 'DELETE' ? undefined : ((vars as { body?: unknown }).body ?? vars),
      }),
    onSettled: () => {
      invalidateFinance(qc)
      invalidate.forEach((queryKey) => qc.invalidateQueries({ queryKey }))
    },
  })
}
