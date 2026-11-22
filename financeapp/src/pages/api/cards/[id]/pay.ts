import { apiRoute, parse, queryParam, unwrap } from '@/lib/api/route'
import { monthLabel } from '@/lib/dates'
import { getCard } from '@/lib/server/finance'
import { idSchema, invoicePaymentSchema } from '@/lib/validation'

/** Pagar a fatura = transferência da conta de pagamento para o cartão. */
export default apiRoute({
  async POST({ req, supabase }) {
    const cardId = parse(idSchema, queryParam(req, 'id'))
    const input = parse(invoicePaymentSchema, req.body)
    await getCard(supabase, cardId)
    return unwrap(
      await supabase
        .from('transactions')
        .insert({
          type: 'transfer',
          amount_cents: input.amount_cents,
          description: `Pagamento da fatura de ${monthLabel(input.invoice_month, 'long')}`,
          category: 'fatura',
          occurred_on: input.paid_on,
          account_id: input.account_id,
          card_id: cardId,
          invoice_month: input.invoice_month,
          payment_method: 'transferencia',
        })
        .select('id')
        .single(),
    )
  },
})
