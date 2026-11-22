import { z } from 'zod'
import { apiRoute, HttpError, parse } from '@/lib/api/route'
import { idSchema, totpCodeSchema } from '@/lib/validation'

/** Confirma um código TOTP: conclui a ativação do 2FA ou o login em duas etapas. */
export default apiRoute(
  {
    async POST({ req, supabase }) {
      const { factorId, code } = parse(z.object({ factorId: idSchema, code: totpCodeSchema }), req.body)
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
      if (error) throw new HttpError(400, 'invalid_code', 'Código inválido ou expirado.', { code: 'Código inválido' })
      return { ok: true }
    },
  },
  { allowPendingMfa: true },
)
