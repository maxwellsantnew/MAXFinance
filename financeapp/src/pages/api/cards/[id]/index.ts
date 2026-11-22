import { apiRoute, HttpError, notFound, parse, queryParam, unwrap } from '@/lib/api/route'
import { CARD_COLUMNS } from '@/lib/server/finance'
import { cardUpdateSchema, idSchema } from '@/lib/validation'

export default apiRoute({
  async PATCH({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    const input = parse(cardUpdateSchema, req.body)
    const row = unwrap(await supabase.from('credit_cards').update(input).eq('id', id).select(CARD_COLUMNS).maybeSingle())
    return row ?? notFound()
  },
  async DELETE({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    const { data, error } = await supabase.from('credit_cards').delete().eq('id', id).select('id')
    if (error?.code === '23503') {
      throw new HttpError(409, 'in_use', 'Este cartão tem compras. Arquive o cartão em vez de excluir.')
    }
    if (!unwrap({ data, error })?.length) notFound()
  },
})
