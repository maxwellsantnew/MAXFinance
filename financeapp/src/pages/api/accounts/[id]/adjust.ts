import { apiRoute, notFound, parse, queryParam, unwrap } from '@/lib/api/route'
import { balancesAsOf } from '@/lib/server/finance'
import { balanceAdjustmentSchema, idSchema } from '@/lib/validation'

/**
 * Ajuste de saldo: o usuário informa o saldo correto numa data e o servidor lança
 * a diferença como "ajuste" (o número do saldo nunca é editado diretamente).
 */
export default apiRoute({
  async POST({ req, supabase }) {
    const id = parse(idSchema, queryParam(req, 'id'))
    const { target_balance_cents, occurred_on } = parse(balanceAdjustmentSchema, req.body)
    const balances = await balancesAsOf(supabase, occurred_on)
    const current = balances.get(id)
    if (current === undefined) notFound()
    const diff = target_balance_cents - current
    if (diff === 0) return { adjusted: false, diff_cents: 0 }
    unwrap(
      await supabase.from('transactions').insert({
        type: diff > 0 ? 'income' : 'expense',
        amount_cents: Math.abs(diff),
        description: 'Ajuste de saldo',
        category: 'ajuste',
        occurred_on,
        account_id: id,
      }),
    )
    return { adjusted: true, diff_cents: diff }
  },
})
