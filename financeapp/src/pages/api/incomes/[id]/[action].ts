import { apiRoute, HttpError, notFound, parse, queryParam, unwrap } from '@/lib/api/route'
import { idSchema, receiveIncomeSchema } from '@/lib/validation'

/** Ações numa renda fixa do mês: receber, desfazer, pular, retomar. */
export default apiRoute({
  async POST({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    switch (queryParam(req, 'action')) {
      case 'receive': {
        const input = parse(receiveIncomeSchema, req.body)
        const txId = unwrap(
          await supabase.rpc('receive_income_occurrence', {
            p_occurrence_id: id,
            p_received_on: input.received_on,
            p_account_id: input.account_id,
            p_amount_cents: input.amount_cents ?? null,
          }),
        )
        return { transaction_id: txId }
      }
      case 'unreceive':
        unwrap(await supabase.rpc('unreceive_income_occurrence', { p_occurrence_id: id }))
        return { ok: true }
      case 'skip':
      case 'unskip': {
        const [from, to] = queryParam(req, 'action') === 'skip' ? ['pending', 'skipped'] : ['skipped', 'pending']
        const rows = unwrap(
          await supabase.from('income_occurrences').update({ status: to }).eq('id', id).eq('status', from).select('id'),
        )
        if (!rows?.length) notFound()
        return { ok: true }
      }
      default:
        throw new HttpError(404, 'not_found', 'Ação desconhecida.')
    }
  },
})
