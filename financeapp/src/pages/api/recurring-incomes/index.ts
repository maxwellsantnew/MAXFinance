import { apiRoute, parse, unwrap } from '@/lib/api/route'
import { recurringIncomeCreateSchema } from '@/lib/validation'

const COLUMNS = 'id, name, amount_cents, day, category, account_id, start_month, end_month, active'

export default apiRoute({
  async GET({ supabase }) {
    return unwrap(await supabase.from('recurring_incomes').select(COLUMNS).order('active', { ascending: false }).order('day'))
  },
  async POST({ req, supabase }) {
    const input = parse(recurringIncomeCreateSchema, req.body)
    return unwrap(await supabase.from('recurring_incomes').insert(input).select(COLUMNS).single())
  },
})
