import { apiRoute, parse, unwrap } from '@/lib/api/route'
import { monthEnd, monthStart } from '@/lib/dates'
import { TRANSACTION_COLUMNS } from '@/lib/server/finance'
import { buildTransactionRow } from '@/lib/server/transactions'
import type { Transaction, TransactionPage } from '@/lib/types'
import { transactionCreateSchema, transactionListQuerySchema } from '@/lib/validation'

export const PAGE_SIZE = 30

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

export default apiRoute({
  async GET({ req, supabase }): Promise<TransactionPage> {
    const q = parse(transactionListQuerySchema, req.query)
    let query = supabase.from('transactions').select(TRANSACTION_COLUMNS, { count: 'exact' })
    query =
      q.fatura && q.card_id
        ? query.eq('invoice_month', q.fatura)
        : query.gte('occurred_on', monthStart(q.mes)).lte('occurred_on', monthEnd(q.mes))
    if (q.type) query = query.eq('type', q.type)
    if (q.category) query = query.eq('category', q.category)
    if (q.account_id) query = query.or(`account_id.eq.${q.account_id},transfer_account_id.eq.${q.account_id}`)
    if (q.card_id) query = query.eq('card_id', q.card_id)
    if (q.q) query = query.ilike('description', `%${escapeLike(q.q)}%`)

    const from = (q.page - 1) * PAGE_SIZE
    const { data, error, count } = await query
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, from + PAGE_SIZE - 1)
    const items = (unwrap({ data, error }) as Transaction[]).map((t) => ({ ...t, amount_cents: Number(t.amount_cents) }))
    return { items, page: q.page, pageSize: PAGE_SIZE, total: count ?? items.length }
  },

  async POST({ req, supabase }) {
    const input = parse(transactionCreateSchema, req.body)
    const row = await buildTransactionRow(supabase, input)
    return unwrap(await supabase.from('transactions').insert(row).select(TRANSACTION_COLUMNS).single())
  },
})
