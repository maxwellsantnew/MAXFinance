import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { apiRoute, HttpError, parse, unwrap } from '@/lib/api/route'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { supabaseEnv } from '@/lib/supabase/env'
import { profileUpdateSchema } from '@/lib/validation'

export const deleteAccountSchema = z.object({
  confirm: z.literal('EXCLUIR', { error: 'Digite EXCLUIR para confirmar.' }),
  password: z.string().max(200).optional(),
})

export default apiRoute({
  async PATCH({ req, supabase, user }) {
    const input = parse(profileUpdateSchema, req.body)
    return unwrap(
      await supabase.from('profiles').update(input).eq('user_id', user.id).select('display_name').single(),
    )
  },

  /** LGPD, art. 18: exclui a conta e, em cascata, todos os dados da pessoa. */
  async DELETE({ req, supabase, user }) {
    const input = parse(deleteAccountSchema, req.body)

    // Quem entra com senha precisa digitá-la de novo (protege contra sessão esquecida aberta).
    const hasPassword = (user.identities ?? []).some((i) => i.provider === 'email')
    if (hasPassword) {
      if (!input.password || !user.email) {
        throw new HttpError(400, 'validation', 'Digite sua senha para confirmar.', { password: 'Digite sua senha.' })
      }
      const { url, anonKey } = supabaseEnv()
      const check = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
      const { error } = await check.auth.signInWithPassword({ email: user.email, password: input.password })
      if (error) throw new HttpError(400, 'validation', 'Senha incorreta.', { password: 'Senha incorreta.' })
      await check.auth.signOut({ scope: 'local' }).catch(() => {})
    }

    const { error } = await createSupabaseAdminClient().auth.admin.deleteUser(user.id)
    if (error) throw new HttpError(500, 'delete_failed', 'Não foi possível excluir a conta. Tente novamente.')

    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    return undefined
  },
})
