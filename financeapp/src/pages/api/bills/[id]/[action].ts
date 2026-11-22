import { apiRoute, HttpError, notFound, parse, queryParam, unwrap } from '@/lib/api/route'
import { invoiceMonthForPurchase } from '@/lib/server/finance'
import { idSchema, payBillSchema } from '@/lib/validation'

/** Ações numa conta fixa do mês: pagar, desfazer pagamento, pular, retomar. */
export default apiRoute({
  async POST({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    switch (queryParam(req, 'action')) {
      case 'pay': {
        const input = parse(payBillSchema, req.body)
        const invoiceMonth = input.card_id
          ? await invoiceMonthForPurchase(supabase, input.card_id, input.paid_on)
          : null
        const txId = unwrap(
          await supabase.rpc('pay_bill_occurrence', {
            p_occurrence_id: id,
            p_paid_on: input.paid_on,
            p_account_id: input.account_id ?? null,
            p_card_id: input.card_id ?? null,
            p_invoice_month: invoiceMonth,
            p_amount_cents: input.amount_cents ?? null,
            p_payment_method: input.card_id ? 'credito' : (input.payment_method ?? null),
          }),
        )
        return { transaction_id: txId }
      }
      case 'unpay':
        unwrap(await supabase.rpc('unpay_bill_occurrence', { p_occurrence_id: id }))
        return { ok: true }
      case 'skip':
      case 'unskip': {
        const [from, to] = queryParam(req, 'action') === 'skip' ? ['pending', 'skipped'] : ['skipped', 'pending']
        const rows = unwrap(
          await supabase.from('bill_occurrences').update({ status: to }).eq('id', id).eq('status', from).select('id'),
        )
        if (!rows?.length) notFound()
        return { ok: true }
      }
      default:
        throw new HttpError(404, 'not_found', 'Ação desconhecida.')
    }
  },
})
