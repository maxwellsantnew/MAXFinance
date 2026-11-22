import { apiRoute, parse, queryParam } from '@/lib/api/route'
import { todayLocal } from '@/lib/dates'
import { monthOverview } from '@/lib/server/finance'
import { monthKeySchema } from '@/lib/validation'

/** Abre um mês: gera contas/rendas fixas do mês (idempotente) e devolve o resumo. */
export default apiRoute({
  GET({ req, supabase }) {
    const month = parse(monthKeySchema, queryParam(req, 'month'))
    return monthOverview(supabase, month, todayLocal())
  },
})
