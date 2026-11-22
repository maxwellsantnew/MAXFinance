import { apiRoute, parse, unwrap } from '@/lib/api/route'
import { recurringBillCreateSchema } from '@/lib/validation'

const COLUMNS = 'id, name, amount_cents, due_day, category, account_id, start_month, end_month, active'

export default apiRoute({
  async GET({ supabase }) {
    return unwrap(await supabase.from('recurring_bills').select(COLUMNS).order('active', { ascending: false }).order('due_day'))
  },
  async POST({ req, supabase }) {
    const input = parse(recurringBillCreateSchema, req.body)
    return unwrap(await supabase.from('recurring_bills').insert(input).select(COLUMNS).single())
  },
})
