/** Regras de texto e de tela dos Planos. Tudo puro, para poder testar. */
import { currentMonthKey, dayOfMonth, formatLongDate, monthDiff, monthKey, monthLabel, todayLocal, type ISODate, type MonthKey } from '@/lib/dates'
import { invoiceMonthFor } from '@/lib/invoice'
import type { FreedomLine, FreeUntilPayday, GoalView, InstallmentGroup, LimitUsage, PurchaseResult } from '@/lib/queries'
import type { CreditCard } from '@/lib/types'

export type Money = (cents: number, options?: { signed?: boolean }) => string

export const PLAN_TABS = ['comprar', 'liberdade', 'dividas', 'metas', 'limites', 'parceladas'] as const
export type PlanTab = (typeof PLAN_TABS)[number]

/** "/planos?mes=2026-12#dividas" -> "dividas". Endereço desconhecido abre a primeira aba. */
export function tabFromPath(path: string): PlanTab {
  const hash = path.split('#')[1] ?? ''
  return PLAN_TABS.find((t) => t === hash) ?? PLAN_TABS[0]
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** 8 -> "8 meses"; 30 -> "2 anos e 6 meses" */
export function durationText(months: number): string {
  if (months < 24) return plural(months, 'mês', 'meses')
  const rest = months % 12
  const years = plural(Math.floor(months / 12), 'ano', 'anos')
  return rest === 0 ? years : `${years} e ${plural(rest, 'mês', 'meses')}`
}

/** "2027-01-05" -> "terça, 5 de janeiro". O dia não se separa do mês na quebra de linha. */
export const friendlyDate = (date: ISODate) => formatLongDate(date).replace('-feira', '').replace(/ de /, '\u00a0de\u00a0')

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "neste mês" ou "em março de 2027". */
export function inMonth(month: MonthKey, current: MonthKey = currentMonthKey()): string {
  return month === current ? 'neste mês' : `em ${monthLabel(month, 'long')}`
}

/** "hoje", "em 5 de janeiro" ou, quando está longe, "em 5 de janeiro de 2028". */
export function onDay(date: ISODate, today: ISODate): string {
  if (date === today) return 'hoje'
  const month = monthLabel(monthKey(date), 'long')
  return `em ${dayOfMonth(date)} de ${monthDiff(monthKey(today), monthKey(date)) < 11 ? month.split(' ')[0] : month}`
}

/** Rótulo curto de eixo, sem "R$" para caber em uma linha: 3000000 -> "30 mil". */
export function axisText(cents: number): string {
  const reais = Math.round(cents / 100)
  const short = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')
  if (Math.abs(reais) >= 1_000_000) return `${short(reais / 1_000_000)}\u00a0mi`
  if (Math.abs(reais) >= 1_000) return `${short(reais / 1_000)}\u00a0mil`
  return String(reais)
}

// Juros ------------------------------------------------------------------------------------
/** "2,9" ou "2,9%" -> 290 (centésimos de por cento). Contratos trazem mais casas: "1,995" vira 2%. Em branco = sem juros. */
export function parseRate(text: string): number | null {
  const clean = text.replace('%', '').trim()
  if (clean === '') return 0
  // Aqui o ponto nunca separa milhar.
  return /^(\d{1,3}([.,]\d{0,4})?|[.,]\d{1,4})$/.test(clean) ? Math.round(Number(`0${clean.replace(',', '.')}`) * 100) : null
}

/** Tem mais casas do que o app guarda? */
export const isRoundedRate = (text: string): boolean => /[.,]\d{3}/.test(text) && parseRate(text) !== null

/** 290 -> "2,9" */
export function rateText(bp: number): string {
  return String(bp / 100).replace('.', ',')
}

// Posso comprar? -----------------------------------------------------------------------------
export interface Answer {
  title: string
  tone: 'positive' | 'warning' | 'negative' | 'neutral'
  reason: string
}

export function purchaseAnswer(result: PurchaseResult, marginCents: number, money: Money, today: ISODate = todayLocal()): Answer {
  const when = onDay(result.tightest_on, today)
  if (result.verdict === 'cabe') {
    return { title: 'Cabe', tone: 'positive', reason: `No momento mais apertado, ${when}, ainda sobram ${money(result.tightest_balance_cents)}.` }
  }
  if (result.verdict === 'apertado') {
    return {
      title: 'Cabe, mas fica apertado', tone: 'warning',
      reason: `${capitalize(when)} sobram só ${money(result.tightest_balance_cents)}, menos que a folga de ${money(marginCents)} para imprevistos.`,
    }
  }
  return { title: 'Hoje não cabe', tone: 'negative', reason: `${capitalize(when)} faltariam ${money(result.short_by_cents)} para fechar as contas.` }
}

/**
 * Sem renda cadastrada a projeção só desce, e "não cabe" seria injusto. A
 * resposta honesta é comparar o primeiro pagamento com o que está livre hoje.
 */
export function answerWithoutIncome(firstPaymentCents: number, free: Pick<FreeUntilPayday, 'min_cents'>, money: Money): Answer {
  const available = Math.max(0, free.min_cents)
  return {
    title: firstPaymentCents <= available ? 'Cabe no que está livre hoje' : 'Passa do que está livre hoje', tone: 'neutral',
    reason: `Você tem ${money(available)} livres até o fim do mês. Para olhar os próximos meses, o app precisa saber quanto entra.`,
  }
}

/**
 * Parcelar fora do cartão (carnê, loja, amigo) não é lançamento de cartão: vira
 * uma dívida sem juros, com uma parcela por mês a partir de hoje.
 */
export function debtFromPurchase(input: { description: string; total_cents: number; installments: number; account_id: string; today: ISODate }) {
  return {
    name: input.description.trim().slice(0, 60),
    kind: 'crediario' as const,
    balance_cents: input.total_cents,
    monthly_rate_bp: 0,
    payment_cents: Math.ceil(input.total_cents / input.installments),
    due_day: Number(input.today.slice(8)),
    account_id: input.account_id,
    start_month: input.today.slice(0, 7),
  }
}

// Linha da liberdade ---------------------------------------------------------------------------
type LineEvent = FreedomLine['events'][number]
export interface Milestone {
  month: MonthKey
  events: LineEvent[]
  /** Quanto este mês devolve, e quanto já voltou somando os anteriores. */
  freed_cents: number
  freed_so_far_cents: number
  /** De 0 a 1: quanto do anel já fechou. */
  progress: number
}

/** Junta tudo que acaba no mesmo mês em um marco só. */
export function milestones(line: FreedomLine): Milestone[] {
  const out: Milestone[] = []
  for (const event of line.events) {
    const last = out[out.length - 1]
    const target = last?.month === event.free_from
      ? last
      : { month: event.free_from, events: [], freed_cents: 0, freed_so_far_cents: 0, progress: 0 }
    if (target !== last) out.push(target)
    target.events.push(event)
    target.freed_cents += event.monthly_cents
    target.freed_so_far_cents = event.freed_so_far_cents
    target.progress = line.monthly_freed_cents > 0 ? event.freed_so_far_cents / line.monthly_freed_cents : 1
  }
  return out
}

/** Mês em que acaba tudo que tem data para acabar. */
export const freeMonth = (line: FreedomLine): MonthKey | null => line.events[line.events.length - 1]?.free_from ?? null

// Compras parceladas ------------------------------------------------------------------------------
/** Quantas parcelas saem em "apagar só as próximas": as de faturas que ainda não abriram. */
export function futureInstallments(group: InstallmentGroup, card: CreditCard | undefined, today: ISODate = todayLocal()): number {
  const open = card ? invoiceMonthFor(today, card) : today.slice(0, 7)
  return group.rows.filter((r) => (r.invoice_month ?? '') > open).length
}

// Metas -------------------------------------------------------------------------------------------------
export type GoalPace =
  | { kind: 'done' }
  | { kind: 'no_plan'; needed_cents: number | null }
  | { kind: 'on_time'; month: MonthKey }
  | { kind: 'late'; month: MonthKey | null; needed_cents: number }

export function goalPace(goal: Pick<GoalView, 'missing_cents' | 'monthly_cents' | 'deadline' | 'reaches_on' | 'needed_monthly_cents'>): GoalPace {
  if (goal.missing_cents === 0) return { kind: 'done' }
  if (goal.monthly_cents === 0) return { kind: 'no_plan', needed_cents: goal.needed_monthly_cents }
  if (goal.deadline && goal.needed_monthly_cents !== null && (goal.reaches_on === null || goal.reaches_on > goal.deadline)) {
    return { kind: 'late', month: goal.reaches_on, needed_cents: goal.needed_monthly_cents }
  }
  return goal.reaches_on ? { kind: 'on_time', month: goal.reaches_on } : { kind: 'no_plan', needed_cents: goal.needed_monthly_cents }
}

// Limites ------------------------------------------------------------------------------------------------
export function limitStatus(limit: LimitUsage, money: Money): { tone: 'accent' | 'warning' | 'negative'; text: string } {
  if (limit.left_cents < 0) return { tone: 'negative', text: `Passou ${money(-limit.left_cents)} do limite` }
  if (limit.left_cents === 0) return { tone: 'warning', text: 'Chegou no limite' }
  if (limit.status === 'near') return { tone: 'warning', text: `Perto do limite: restam ${money(limit.left_cents)}` }
  return { tone: 'accent', text: `Restam ${money(limit.left_cents)}` }
}
