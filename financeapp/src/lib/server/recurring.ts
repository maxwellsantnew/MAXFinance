import type { ServerSupabase } from '@/lib/supabase/server'
import { unwrap } from '@/lib/api/route'
import { dateInMonth, type MonthKey } from '@/lib/dates'

type Table = 'bill_occurrences' | 'income_occurrences'

/**
 * Depois de editar um item recorrente, ajusta as ocorrências AINDA PENDENTES a
 * partir de `fromMonth` (as já pagas/recebidas guardam o valor da época).
 */
export async function syncPendingOccurrences(
  supabase: ServerSupabase,
  table: Table,
  recurringId: string,
  fromMonth: MonthKey,
  changes: { amount_cents?: number; day?: number; end_month?: MonthKey | null; active?: boolean },
) {
  const fk = table === 'bill_occurrences' ? 'recurring_bill_id' : 'recurring_income_id'
  const dateCol = table === 'bill_occurrences' ? 'due_on' : 'expected_on'

  // Encerrada ou pausada: remove as pendentes que não fazem mais sentido.
  if (changes.end_month) {
    unwrap(await supabase.from(table).delete().eq(fk, recurringId).eq('status', 'pending').gt('month', changes.end_month))
  }
  if (changes.active === false) {
    unwrap(await supabase.from(table).delete().eq(fk, recurringId).eq('status', 'pending').gt('month', fromMonth))
  }

  if (changes.amount_cents === undefined && changes.day === undefined) return
  const pending = unwrap(
    await supabase.from(table).select('id, month').eq(fk, recurringId).eq('status', 'pending').gte('month', fromMonth),
  ) as Array<{ id: string; month: MonthKey }>
  await Promise.all(
    pending.map((o) =>
      supabase
        .from(table)
        .update({
          ...(changes.amount_cents !== undefined ? { amount_cents: changes.amount_cents } : {}),
          ...(changes.day !== undefined ? { [dateCol]: dateInMonth(o.month, changes.day) } : {}),
        })
        .eq('id', o.id)
        .then(unwrap),
    ),
  )
}
