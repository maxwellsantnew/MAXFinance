import { apiRoute, notFound, parse, queryParam, unwrap } from '@/lib/api/route'
import { currentMonthKey } from '@/lib/dates'
import { syncPendingOccurrences } from '@/lib/server/recurring'
import { idSchema, monthKeySchema, recurringIncomeUpdateSchema } from '@/lib/validation'

const COLUMNS = 'id, name, amount_cents, day, category, account_id, start_month, end_month, active'

export default apiRoute({
  async PATCH({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    const input = parse(recurringIncomeUpdateSchema, req.body)
    const fromMonth = parse(monthKeySchema, queryParam(req, 'a_partir_de') ?? currentMonthKey())
    const row = unwrap(await supabase.from('recurring_incomes').update(input).eq('id', id).select(COLUMNS).maybeSingle())
    if (!row) notFound()
    await syncPendingOccurrences(supabase, 'income_occurrences', id, fromMonth, {
      amount_cents: input.amount_cents,
      day: input.day,
      end_month: input.end_month,
      active: input.active,
    })
    return row
  },
  async DELETE({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    const rows = unwrap(await supabase.from('recurring_incomes').delete().eq('id', id).select('id'))
    if (!rows?.length) notFound()
  },
})
