import { z } from 'zod'
import { apiRoute, HttpError, parse } from '@/lib/api/route'
import { convertLegacyState, legacyStateSchema } from '@/lib/legacy'

export const config = { api: { bodyParser: { sizeLimit: '5mb' } } }

/** Importa os dados da versão antiga (decifrados no navegador) em uma transação só. */
export default apiRoute({
  async POST({ req, supabase }) {
    const { data } = parse(z.object({ data: z.unknown() }), req.body)
    const parsed = legacyStateSchema.safeParse(data)
    if (!parsed.success) throw new HttpError(400, 'invalid', 'Não reconhecemos o formato dos dados antigos.')
    const { notes, ...rows } = convertLegacyState(parsed.data)
    const { error } = await supabase.rpc('import_legacy_rows', { p: rows })
    if (error) {
      if (error.code === 'P0001') throw new HttpError(409, 'already_imported', 'Os dados deste aparelho já foram importados.')
      throw new HttpError(400, 'import_failed', 'Não foi possível importar os dados. Nada foi gravado.')
    }
    return {
      counts: {
        accounts: rows.accounts.length,
        cards: rows.credit_cards.length,
        bills: rows.recurring_bills.length,
        transactions: rows.transactions.length,
      },
      notes,
    }
  },
})
