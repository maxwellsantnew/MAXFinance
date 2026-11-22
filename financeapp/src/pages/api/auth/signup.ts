import { apiRoute, appUrl, HttpError, parse } from '@/lib/api/route'
import { TERMS_VERSION } from '@/lib/legal'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { signupSchema } from '@/lib/validation'

export default apiRoute(
  {
    async POST({ req, supabase }) {
      const { name, email, password } = parse(signupSchema, req.body)
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${appUrl(req)}/api/auth/confirm?next=/`,
          data: { display_name: name },
        },
      })
      if (error) {
        if (error.code === 'weak_password') {
          throw new HttpError(400, 'weak_password', 'Senha fraca ou encontrada em vazamentos. Escolha outra.', {
            password: 'Escolha uma senha mais forte',
          })
        }
        if (error.code === 'user_already_exists' || error.code === 'email_exists') {
          throw new HttpError(409, 'user_exists', 'Já existe uma conta com este e-mail. Tente entrar.')
        }
        if (error.status === 429) throw new HttpError(429, 'rate_limited', 'Muitas tentativas. Aguarde alguns minutos.')
        throw new HttpError(400, 'signup_failed', 'Não foi possível criar a conta. Tente novamente.')
      }

      // O aceite é gravado pelo servidor (o checkbox foi validado acima), com a
      // versão dos termos e a data. Se falhar, o app pede o aceite no primeiro acesso.
      if (data.user && data.user.identities?.length) {
        try {
          await createSupabaseAdminClient()
            .from('profiles')
            .update({ terms_version: TERMS_VERSION, accepted_terms_at: new Date().toISOString() })
            .eq('user_id', data.user.id)
        } catch {
          console.error('[api] signup: não foi possível registrar o aceite dos termos')
        }
      }

      return { needsConfirmation: !data.session }
    },
  },
  { auth: 'none' },
)
