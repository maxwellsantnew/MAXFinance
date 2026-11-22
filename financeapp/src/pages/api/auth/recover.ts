import { z } from 'zod'
import { apiRoute, appUrl, parse } from '@/lib/api/route'
import { emailSchema } from '@/lib/validation'

export default apiRoute(
  {
    async POST({ req, supabase }) {
      const { email } = parse(z.object({ email: emailSchema }), req.body)
      await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${appUrl(req)}/api/auth/confirm?type=recovery&next=/redefinir-senha`,
      })
      // Sempre a mesma resposta, exista ou não a conta.
      return { ok: true }
    },
  },
  { auth: 'none' },
)
