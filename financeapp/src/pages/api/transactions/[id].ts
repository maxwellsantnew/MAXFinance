import { apiRoute, notFound, parse, queryParam, unwrap } from '@/lib/api/route'
import { TRANSACTION_COLUMNS } from '@/lib/server/finance'
import { buildTransactionRow } from '@/lib/server/transactions'
import { idSchema, transactionCreateSchema } from '@/lib/validation'

export default apiRoute({
  async PATCH({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    const input = parse(transactionCreateSchema, req.body)
    const row = await buildTransactionRow(supabase, input)
    const updated = unwrap(
      await supabase.from('transactions').update(row).eq('id', id).select(TRANSACTION_COLUMNS).maybeSingle(),
    )
    return updated ?? notFound()
  },
  async DELETE({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    const rows = unwrap(await supabase.from('transactions').delete().eq('id', id).select('id'))
    if (!rows?.length) notFound()
  },
})
