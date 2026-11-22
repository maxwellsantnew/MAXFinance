import { apiRoute, unwrap } from '@/lib/api/route'
import { TERMS_VERSION } from '@/lib/legal'

/** Registra o aceite da versão atual dos Termos e da Política de Privacidade. */
export default apiRoute({
  async POST({ supabase, user }) {
    unwrap(
      await supabase
        .from('profiles')
        .update({ terms_version: TERMS_VERSION, accepted_terms_at: new Date().toISOString() })
        .eq('user_id', user.id),
    )
    return { terms_version: TERMS_VERSION }
  },
})
