import { apiRoute, parse, unwrap } from '@/lib/api/route'
import { todayLocal } from '@/lib/dates'
import { CARD_COLUMNS, listCardsWithInvoices } from '@/lib/server/finance'
import { cardCreateSchema } from '@/lib/validation'

export default apiRoute({
  GET: ({ supabase }) => listCardsWithInvoices(supabase, todayLocal()),
  async POST({ req, supabase }) {
    const input = parse(cardCreateSchema, req.body)
    return unwrap(await supabase.from('credit_cards').insert(input).select(CARD_COLUMNS).single())
  },
})
