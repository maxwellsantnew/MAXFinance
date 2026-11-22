import type { EmailOtpType } from '@supabase/supabase-js'
import { apiRoute, queryParam, safeNextPath } from '@/lib/api/route'

const TYPES: EmailOtpType[] = ['email', 'signup', 'recovery', 'email_change', 'invite', 'magiclink']

/** Link dos e-mails (confirmação, recuperação, troca de e-mail): valida o token no servidor. */
export default apiRoute(
  {
    async GET({ req, res, supabase }) {
      const tokenHash = queryParam(req, 'token_hash')
      const type = queryParam(req, 'type') as EmailOtpType | undefined
      const next = safeNextPath(queryParam(req, 'next'))
      const code = queryParam(req, 'code')

      let ok = false
      if (tokenHash && type && TYPES.includes(type)) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
        ok = !error
      } else if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        ok = !error
      }
      res.redirect(303, ok ? next : '/login?erro=link')
    },
  },
  { auth: 'none' },
)
