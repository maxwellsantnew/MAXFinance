import { apiRoute, unwrap } from '@/lib/api/route'
import { todayLocal } from '@/lib/dates'

/** Tabelas com dados da pessoa (o RLS garante que só voltam as linhas dela). */
export const EXPORT_TABLES = [
  'profiles',
  'accounts',
  'credit_cards',
  'recurring_bills',
  'recurring_incomes',
  'bill_occurrences',
  'income_occurrences',
  'transactions',
] as const

/** LGPD, art. 18: cópia de todos os dados da pessoa em JSON. */
export default apiRoute({
  async GET({ res, supabase, user }) {
    const entries = await Promise.all(
      EXPORT_TABLES.map(async (table) => [table, unwrap(await supabase.from(table).select('*').eq('user_id', user.id))] as const),
    )
    const today = todayLocal()
    res.setHeader('Content-Disposition', `attachment; filename="maxfinance-meus-dados-${today}.json"`)
    return {
      exported_at: new Date().toISOString(),
      user: { id: user.id, email: user.email, created_at: user.created_at },
      data: Object.fromEntries(entries),
    }
  },
})
