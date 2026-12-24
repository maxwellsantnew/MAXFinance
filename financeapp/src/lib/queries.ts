/**
 * Dados para as telas. Tudo vem do cofre aberto neste aparelho: não há servidor.
 *
 * Leituras são calculadas na hora a partir dos dados; depois de qualquer
 * mudança, todas as telas já mostram o valor novo.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { fromZonedTime } from 'date-fns-tz'
import * as ledger from './engine/ledger'
import * as planning from './engine/planning'
import { normalizeHome, type Settings, type VaultData } from './engine/schema'
import { monthInsights } from './engine/summary'
import { addDays, APP_TIME_ZONE, monthKey, todayLocal, type ISODate, type MonthKey } from './dates'
import { formatBRL } from './money'
import { change, useVaultState } from './vault/client'

export type { CardWithInvoices, MonthOverview, Analytics, BillAction, IncomeAction } from './engine/ledger'
export type {
  DebtView, FreedomLine, FreeUntilPayday, GoalView, InstallmentGroup, LimitUsage, PurchaseResult, PurchaseTest,
} from './engine/planning'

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

export interface LocalQuery<T> {
  data: T | undefined
  isSuccess: boolean
  isPending: boolean
}

// Hoje ------------------------------------------------------------------------------------
let day = todayLocal()
let midnight: ReturnType<typeof setTimeout> | undefined
const dayListeners = new Set<() => void>()
const WAKE = ['visibilitychange', 'pageshow'] as const

/** Confere se o dia virou. No celular o relógio para em segundo plano: por isso também roda ao voltar para o app. */
export function checkDay() {
  clearTimeout(midnight)
  if (dayListeners.size > 0) {
    const next = fromZonedTime(`${addDays(todayLocal(), 1)}T00:00:00`, APP_TIME_ZONE).getTime()
    midnight = setTimeout(checkDay, Math.max(1000, next - Date.now()))
  }
  const now = todayLocal()
  if (now === day) return
  day = now
  dayListeners.forEach((l) => l())
}

export function watchDay(listener: () => void): () => void {
  const first = dayListeners.size === 0
  dayListeners.add(listener)
  if (first) {
    if (typeof window !== 'undefined') WAKE.forEach((name) => window.addEventListener(name, checkDay, true))
    checkDay()
  }
  return () => {
    dayListeners.delete(listener)
    if (dayListeners.size > 0) return
    clearTimeout(midnight)
    if (typeof window !== 'undefined') WAKE.forEach((name) => window.removeEventListener(name, checkDay, true))
  }
}

export const readDay = () => day
/** O dia de hoje. A tela só é desenhada de novo quando ele muda. */
export const useToday = (): ISODate => useSyncExternalStore(watchDay, readDay, readDay)

function useLocal<T>(compute: (data: VaultData, today: ISODate) => T): LocalQuery<T> {
  const { data } = useVaultState()
  const today = useToday()
  const value = useMemo(() => (data ? compute(data, today) : undefined), [data, compute, today])
  return { data: value, isSuccess: data !== null, isPending: data === null }
}

export interface LocalMutation<V, R> {
  mutateAsync: (vars: V) => Promise<R>
  isPending: boolean
}

/** Ação que muda os dados. A promessa só resolve depois de gravado. */
export function useChange<V, R>(run: (draft: VaultData, vars: V) => R): LocalMutation<V, R> {
  const [pending, setPending] = useState(0)
  const mutateAsync = useCallback(async (vars: V) => {
    setPending((n) => n + 1)
    try {
      return await change((draft) => run(draft, vars))
    } finally {
      setPending((n) => n - 1)
    }
  }, [run])
  return { mutateAsync, isPending: pending > 0 }
}

// Contas, cartões e lançamentos -----------------------------------------------------------
const readAccounts = (d: VaultData, today: ISODate) => ledger.listAccounts(d, today)
const readCards = (d: VaultData, today: ISODate) => ledger.listCards(d, today)
export const useAccounts = () => useLocal(readAccounts)
export const useCards = () => useLocal(readCards)
export const useRecurringBills = () => useLocal(ledger.listRecurringBills)
export const useRecurringIncomes = () => useLocal(ledger.listRecurringIncomes)
export const useAnalytics = (month: MonthKey) => useLocal(useCallback((d: VaultData) => ledger.analytics(d, month), [month]))

let generating = false

/**
 * Gera as contas e rendas fixas do mês visto e também as dos meses em que o app não
 * foi aberto. Tudo em uma gravação só, porque cada uma recriptografa o cofre.
 */
export function useGeneratedMonths(month: MonthKey) {
  const { data } = useVaultState()
  const current = monthKey(useToday())
  useEffect(() => {
    if (!data || generating) return
    const missing = [ledger.missingUntil(data, current), ledger.missingOccurrences(data, month)]
    if (missing.every((m) => m.bills.length + m.incomes.length === 0)) return
    generating = true
    change((draft) => {
      ledger.ensureUntil(draft, current)
      ledger.ensureMonth(draft, month)
    }).catch(() => {}).finally(() => { generating = false })
  }, [data, month, current])
}

/** Resumo do mês, já com as contas e rendas fixas dele. */
export function useMonth(month: MonthKey) {
  useGeneratedMonths(month)
  return useLocal(useCallback((d: VaultData, today: ISODate) => ledger.monthOverview(d, month, today), [month]))
}

export function useTransactions(filters: TransactionFilters) {
  const key = JSON.stringify(filters)
  return useLocal(useCallback((d: VaultData) => ledger.listTransactions(d, JSON.parse(key)), [key]))
}

type Edit = { id: string; input: unknown }
const createTransaction = (d: VaultData, input: unknown) => ledger.createTransaction(d, input)
const updateTransaction = (d: VaultData, { id, input }: Edit) => ledger.updateTransaction(d, id, input)
export const useCreateTransaction = () => useChange(createTransaction)
export const useUpdateTransaction = () => useChange(updateTransaction)
export const useDeleteTransaction = () => useChange(ledger.deleteTransaction)

export const useCreateAccount = () => useChange(ledger.createAccount)
const updateAccount = (d: VaultData, { id, input }: Edit) => ledger.updateAccount(d, id, input)
export const useUpdateAccount = () => useChange(updateAccount)
export const useDeleteAccount = () => useChange(ledger.deleteAccount)
const adjustBalance = (d: VaultData, { id, input }: Edit) => ledger.adjustBalance(d, id, input)
export const useAdjustBalance = () => useChange(adjustBalance)

export const useCreateCard = () => useChange(ledger.createCard)
const updateCard = (d: VaultData, { id, input }: Edit) => ledger.updateCard(d, id, input)
export const useUpdateCard = () => useChange(updateCard)
export const useDeleteCard = () => useChange(ledger.deleteCard)
const payInvoice = (d: VaultData, { id, input }: Edit) => ledger.payInvoice(d, id, input)
export const usePayInvoice = () => useChange(payInvoice)

// Compras parceladas ------------------------------------------------------------------------
const readGroups = (d: VaultData, today: ISODate) => planning.listInstallmentGroups(d, today)
export const useInstallmentGroups = () => useLocal(readGroups)
export const useCreateInstallments = () => useChange(ledger.createInstallments)
const updateInstallments = (d: VaultData, { id, input }: Edit) => ledger.updateInstallments(d, id, input)
export const useUpdateInstallments = () => useChange(updateInstallments)
const deleteInstallments = (d: VaultData, { group, scope }: { group: string; scope: 'all' | 'future' }) => ledger.deleteInstallments(d, group, scope)
export const useDeleteInstallments = () => useChange(deleteInstallments)

// Contas fixas e rendas fixas ------------------------------------------------------------------
type EditFrom = Edit & { from?: MonthKey }
export const useCreateBill = () => useChange(ledger.createBill)
const updateBill = (d: VaultData, { id, input, from }: EditFrom) => ledger.updateBill(d, id, input, from)
export const useUpdateBill = () => useChange(updateBill)
export const useDeleteBill = () => useChange(ledger.deleteBill)
export const useCreateIncome = () => useChange(ledger.createIncome)
const updateIncome = (d: VaultData, { id, input, from }: EditFrom) => ledger.updateIncome(d, id, input, from)
export const useUpdateIncome = () => useChange(updateIncome)
export const useDeleteIncome = () => useChange(ledger.deleteIncome)
const endRecurring = (d: VaultData, { id, month }: { id: string; month: MonthKey }) => ledger.endRecurring(d, id, month)
/** Encerra uma conta ou renda fixa e devolve o primeiro mês em que ela não aparece mais. */
export const useEndRecurring = () => useChange(endRecurring)
export const useEndsFrom = (id: string | undefined, month: MonthKey) =>
  useLocal(useCallback((d: VaultData) => (id ? ledger.endsFrom(d, id, month) : month), [id, month]))

const billAction = (d: VaultData, v: { id: string; action: ledger.BillAction; body?: unknown }) => ledger.billAction(d, v.id, v.action, v.body)
export const useBillAction = () => useChange(billAction)
const incomeAction = (d: VaultData, v: { id: string; action: ledger.IncomeAction; body?: unknown }) => ledger.incomeAction(d, v.id, v.action, v.body)
export const useIncomeAction = () => useChange(incomeAction)

// Planejamento --------------------------------------------------------------------------------------
const readDebts = (d: VaultData, today: ISODate) => planning.listDebts(d, today)
export const useDebts = () => useLocal(readDebts)
export const useCreateDebt = () => useChange(planning.createDebt)
const updateDebt = (d: VaultData, { id, input }: Edit) => planning.updateDebt(d, id, input)
export const useUpdateDebt = () => useChange(updateDebt)
export const useDeleteDebt = () => useChange(planning.deleteDebt)
const payDebt = (d: VaultData, { id, input }: Edit) => planning.payDebt(d, id, input)
export const usePayDebt = () => useChange(payDebt)
export const usePayoffPlans = (extraCents: number) => useLocal(useCallback((d: VaultData) => planning.payoffPlans(d, extraCents), [extraCents]))

const readGoals = (d: VaultData, today: ISODate) => planning.listGoals(d, today)
export const useGoals = () => useLocal(readGoals)
export const useCreateGoal = () => useChange(planning.createGoal)
const updateGoal = (d: VaultData, { id, input }: Edit) => planning.updateGoal(d, id, input)
export const useUpdateGoal = () => useChange(updateGoal)
export const useDeleteGoal = () => useChange(planning.deleteGoal)
const addGoalEntry = (d: VaultData, { id, input }: Edit) => planning.addGoalEntry(d, id, input)
export const useAddGoalEntry = () => useChange(addGoalEntry)
export const useDeleteGoalEntry = () => useChange(planning.deleteGoalEntry)

export const useLimits = (month: MonthKey) => useLocal(useCallback((d: VaultData) => planning.limitUsage(d, month), [month]))
export const useSetLimit = () => useChange(planning.setLimit)

const readFree = (d: VaultData, today: ISODate) => planning.freeUntilPayday(d, today)
export const useFreeUntilPayday = () => useLocal(readFree)
const readFreedom = (d: VaultData, today: ISODate) => planning.freedomLine(d, today)
export const useFreedomLine = () => useLocal(readFreedom)
/** `null` enquanto o formulário não estiver preenchido. */
export function useCanBuy(test: planning.PurchaseTest | null) {
  const key = JSON.stringify(test)
  return useLocal(useCallback((d: VaultData, today: ISODate) => {
    const input = JSON.parse(key) as planning.PurchaseTest | null
    return input ? planning.canBuy(d, input, today) : null
  }, [key]))
}
/** Conta ou renda fixa em aberto que parece ser este lançamento. `null` enquanto o formulário não estiver preenchido. */
export function usePendingMatch(entry: Parameters<typeof planning.pendingMatch>[1] | null) {
  const key = JSON.stringify(entry)
  return useLocal(useCallback((d: VaultData) => {
    const input = JSON.parse(key) as typeof entry
    return input ? planning.pendingMatch(d, input) : null
  }, [key]))
}
const readDues = (d: VaultData, today: ISODate) => planning.upcomingDues(d, today)
export const useUpcomingDues = () => useLocal(readDues)
const readOverdue = (d: VaultData, today: ISODate) => planning.overdueDues(d, today)
export const useOverdueDues = () => useLocal(readOverdue)
export const useMonthInsights = (month: MonthKey) => useLocal(useCallback((d: VaultData, today: ISODate) => monthInsights(d, month, today), [month]))

// Preferências ------------------------------------------------------------------------------------------
const readSettings = (d: VaultData) => d.settings
export const useSettings = () => useLocal(readSettings)
const updateSettings = (d: VaultData, patch: Partial<Settings>) => {
  Object.assign(d.settings, patch)
  d.settings.home = normalizeHome(d.settings.home)
}
export const useUpdateSettings = () => useChange(updateSettings)

const readName = (d: VaultData) => d.display_name
export const useDisplayName = () => useLocal(readName)
export const useSetDisplayName = () => useChange(ledger.setDisplayName)

const NBSP = '\u00a0'
const HIDDEN = `R$${NBSP}••••`
/** Formata dinheiro para a tela, respeitando "esconder valores". O "R$" nunca se separa do número. */
export function useMoney() {
  const hidden = useVaultState().data?.settings.hide_values ?? false
  return useCallback((cents: number, options?: { signed?: boolean }) => (hidden ? HIDDEN : formatBRL(cents, options).replace(' ', NBSP)), [hidden])
}
