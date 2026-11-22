import { apiRoute, parse, queryParam, unwrap } from '@/lib/api/route'
import { addMonths, monthEnd, monthStart, type MonthKey } from '@/lib/dates'
import { monthKeySchema } from '@/lib/validation'

interface BreakdownRow { occurred_on: string; category: string; payment_method: string | null; on_card: boolean; total_cents: number }
interface TotalsRow { month: MonthKey; income_cents: number; expense_cents: number }

export default apiRoute({
  async GET({ req, supabase }) {
    const month = parse(monthKeySchema, queryParam(req, 'mes'))
    const firstMonth = addMonths(month, -5)
    const [totals, breakdown] = await Promise.all([
      supabase.rpc('monthly_totals', { p_from: monthStart(firstMonth), p_to: monthEnd(month) }),
      supabase.rpc('expense_breakdown', { p_from: monthStart(month), p_to: monthEnd(month) }),
    ])

    const byMonth = new Map((unwrap(totals) as TotalsRow[]).map((r) => [r.month, r]))
    const trend = Array.from({ length: 6 }, (_, i) => {
      const m = addMonths(firstMonth, i)
      const row = byMonth.get(m)
      return { month: m, income_cents: Number(row?.income_cents ?? 0), expense_cents: Number(row?.expense_cents ?? 0) }
    })

    const categories = new Map<string, number>()
    const days = new Map<string, number>()
    const methods = new Map<string, number>()
    for (const r of unwrap(breakdown) as BreakdownRow[]) {
      const v = Number(r.total_cents)
      categories.set(r.category, (categories.get(r.category) ?? 0) + v)
      days.set(r.occurred_on, (days.get(r.occurred_on) ?? 0) + v)
      const method = r.on_card ? 'credito' : (r.payment_method ?? 'outros')
      methods.set(method, (methods.get(method) ?? 0) + v)
    }
    const toList = (m: Map<string, number>) => [...m].map(([key, cents]) => ({ key, cents }))

    return {
      month,
      trend,
      byCategory: toList(categories).sort((a, b) => b.cents - a.cents),
      byDay: toList(days).sort((a, b) => a.key.localeCompare(b.key)),
      byPaymentMethod: toList(methods).sort((a, b) => b.cents - a.cents),
    }
  },
})
