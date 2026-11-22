import { apiRoute, HttpError, parse } from '@/lib/api/route'
import { loginSchema } from '@/lib/validation'

export default apiRoute(
  {
    async POST({ req, supabase }) {
      const { email, password } = parse(loginSchema, req.body)
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        if (error.code === 'email_not_confirmed') {
          throw new HttpError(403, 'email_not_confirmed', 'Confirme seu e-mail antes de entrar. Veja sua caixa de entrada.')
        }
        // Mensagem única para não revelar se o e-mail existe.
        throw new HttpError(401, 'invalid_credentials', 'E-mail ou senha incorretos.')
      }
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        const { data: factors } = await supabase.auth.mfa.listFactors()
        return { mfaRequired: true, factorId: factors?.totp[0]?.id ?? null }
      }
      return { mfaRequired: false }
    },
  },
  { auth: 'none' },
)
