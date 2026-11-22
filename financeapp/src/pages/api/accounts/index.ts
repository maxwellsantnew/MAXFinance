import { apiRoute, parse, unwrap } from '@/lib/api/route'
import { todayLocal } from '@/lib/dates'
import { ACCOUNT_COLUMNS, listAccounts } from '@/lib/server/finance'
import { accountCreateSchema } from '@/lib/validation'

export default apiRoute({
  GET: ({ supabase }) => listAccounts(supabase, todayLocal()),
  async POST({ req, supabase }) {
    const input = parse(accountCreateSchema, req.body)
    return unwrap(await supabase.from('accounts').insert(input).select(ACCOUNT_COLUMNS).single())
  },
})
