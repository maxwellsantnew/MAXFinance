/**
 * Resumo do mês em texto, feito no próprio aparelho com regras simples.
 * Substitui o antigo chat com IA, que mandava os dados para fora.
 */
import { addMonths, daysBetween, monthEnd, monthKey, monthLabel, todayLocal, type ISODate, type MonthKey } from '../dates'
import { formatBRL } from '../money'
import { analytics } from './ledger'
import { freedomLine, limitUsage, overdueDues, type Due } from './planning'
import type { VaultData } from './schema'

export interface Insight { tone: 'good' | 'warn' | 'info'; text: string }

const lateText = (d: Due) => (d.kind === 'bill' ? `A conta "${d.label}"` : d.kind === 'debt' ? `A parcela de "${d.label}"` : `A ${d.label.replace('Fatura', 'fatura')}`)

export function monthInsights(data: VaultData, month: MonthKey, today: ISODate = todayLocal()): Insight[] {
  const out: Insight[] = []
  // O texto já sai pronto daqui, então "esconder valores" precisa valer aqui também.
  const money = (cents: number) => (data.settings.hide_values ? 'R$ ••••' : formatBRL(cents))
  const stats = analytics(data, month)
  const current = stats.trend[stats.trend.length - 1]
  // Mês que só tem parcela de compra antiga não mostra como a pessoa gasta: puxaria a média para baixo.
  const lived = new Set(data.transactions.filter((t) => t.type === 'expense' && t.category !== 'ajuste' && !t.installment_group).map((t) => monthKey(t.occurred_on)))
  const past = stats.trend.slice(0, -1).filter((m) => m.expense_cents > 0 && lived.has(m.month)).slice(-3)
  const average = past.length > 0 ? Math.round(past.reduce((a, m) => a + m.expense_cents, 0) / past.length) : null
  const closed = month < monthKey(today)
  const overdue = overdueDues(data, today)

  if (overdue.length > 0) {
    const sum = overdue.reduce((a, b) => a + b.amount_cents, 0)
    out.push({
      tone: 'warn',
      text: overdue.length === 1
        ? `${lateText(overdue[0])} está atrasada (${money(sum)}).`
        : `Há ${overdue.length} contas atrasadas, somando ${money(sum)}.`,
    })
  }
  for (const limit of limitUsage(data, month).filter((l) => l.status !== 'ok').slice(0, 2)) {
    out.push(limit.status === 'over'
      ? { tone: 'warn', text: `O limite de ${limit.category} passou em ${money(-limit.left_cents)}.` }
      : { tone: 'warn', text: `Você já usou ${limit.percent}% do limite de ${limit.category}.` })
  }
  if (average !== null && current.expense_cents > 0) {
    const change = Math.round(((current.expense_cents - average) / average) * 100)
    if (closed && Math.abs(change) >= 5) {
      out.push({
        tone: change > 0 ? 'warn' : 'good',
        text: `Em ${monthLabel(month, 'long')} você gastou ${Math.abs(change)}% ${change > 0 ? 'a mais' : 'a menos'} que a média dos meses anteriores (${money(average)}).`,
      })
    } else if (!closed && current.expense_cents > average) {
      const left = daysBetween(today, monthEnd(month))
      out.push({ tone: 'warn', text: `Os gastos já passaram da sua média mensal (${money(average)})${left > 0 ? `, e ${left === 1 ? 'falta 1 dia' : `faltam ${left} dias`} para o mês acabar` : ''}.` })
    }
  }
  const [top] = stats.byCategory
  if (top && current.expense_cents > 0) {
    out.push({ tone: 'info', text: `O maior gasto foi com ${top.key}: ${money(top.cents)}, ${Math.round((top.cents / current.expense_cents) * 100)}% do total.` })
  }
  if (current.income_cents > 0 && closed) {
    const kept = current.income_cents - current.expense_cents
    out.push(kept >= 0
      ? { tone: 'good', text: `Sobraram ${money(kept)} do que entrou.` }
      : { tone: 'warn', text: `Saíram ${money(-kept)} a mais do que entrou.` })
  }
  const next = freedomLine(data, today).events[0]
  if (!closed && next && next.free_from <= addMonths(month, 2)) {
    out.push({ tone: 'good', text: `"${next.label}" acaba em ${monthLabel(next.last_month, 'long')}. Depois disso sobram ${money(next.monthly_cents)} por mês.` })
  }
  return out
}
