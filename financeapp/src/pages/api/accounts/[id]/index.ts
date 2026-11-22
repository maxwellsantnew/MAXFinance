import { apiRoute, HttpError, notFound, parse, queryParam, unwrap } from '@/lib/api/route'
import { ACCOUNT_COLUMNS } from '@/lib/server/finance'
import { accountUpdateSchema, idSchema } from '@/lib/validation'

export default apiRoute({
  async PATCH({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    const input = parse(accountUpdateSchema, req.body)
    const row = unwrap(await supabase.from('accounts').update(input).eq('id', id).select(ACCOUNT_COLUMNS).maybeSingle())
    return row ?? notFound()
  },
  async DELETE({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    const { data, error } = await supabase.from('accounts').delete().eq('id', id).select('id')
    if (error?.code === '23503') {
      throw new HttpError(409, 'in_use', 'Esta conta tem lançamentos. Arquive a conta em vez de excluir.')
    }
    if (!unwrap({ data, error })?.length) notFound()
  },
})
