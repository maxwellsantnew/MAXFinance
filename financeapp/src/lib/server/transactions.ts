import type { ServerSupabase } from '@/lib/supabase/server'
import type { TransactionCreateInput } from '@/lib/validation'
import { getCard, invoiceMonthForPurchase } from './finance'

/** Monta a linha a gravar a partir de dados já validados pelo zod. */
export async function buildTransactionRow(supabase: ServerSupabase, input: TransactionCreateInput) {
  const row = {
    type: input.type,
    amount_cents: input.amount_cents,
    occurred_on: input.occurred_on,
    description: input.description,
    category: input.category as string | undefined,
    account_id: input.account_id ?? null,
    card_id: input.card_id ?? null,
    transfer_account_id: null as string | null,
    invoice_month: null as string | null,
    payment_method: input.payment_method ?? null,
  }

  if (input.type === 'transfer') {
    row.payment_method = row.payment_method ?? 'transferencia'
    if (input.card_id) {
      await getCard(supabase, input.card_id)
      row.invoice_month = input.invoice_month ?? null
      row.category = 'fatura'
      row.description = input.description || 'Pagamento de fatura'
    } else {
      row.transfer_account_id = input.transfer_account_id ?? null
      row.category = 'transferência'
      row.description = input.description || 'Transferência entre contas'
    }
    return row
  }

  if (input.card_id) {
    // A fatura é sempre calculada no servidor a partir do fechamento do cartão.
    row.invoice_month = await invoiceMonthForPurchase(supabase, input.card_id, input.occurred_on)
    row.payment_method = 'credito'
  }
  return row
}
