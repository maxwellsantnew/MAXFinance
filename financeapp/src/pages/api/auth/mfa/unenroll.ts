import { z } from 'zod'
import { apiRoute, HttpError, parse } from '@/lib/api/route'
import { idSchema } from '@/lib/validation'

export default apiRoute({
  async POST({ req, supabase }) {
    const { factorId } = parse(z.object({ factorId: idSchema }), req.body)
    const { error } = await supabase.auth.mfa.unenroll({ factorId })
    if (error) throw new HttpError(400, 'unenroll_failed', 'Não foi possível desativar o 2FA.')
    // Renova a sessão para refletir o novo nível de autenticação.
    await supabase.auth.refreshSession()
    return { ok: true }
  },
})
