import { z } from 'zod'
import { apiRoute, HttpError, parse } from '@/lib/api/route'
import { passwordSchema } from '@/lib/validation'

export default apiRoute({
  async POST({ req, supabase }) {
    const { password } = parse(z.object({ password: passwordSchema }), req.body)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      if (error.code === 'weak_password') {
        throw new HttpError(400, 'weak_password', 'Senha fraca ou encontrada em vazamentos. Escolha outra.')
      }
      if (error.code === 'same_password') {
        throw new HttpError(400, 'same_password', 'A nova senha precisa ser diferente da atual.')
      }
      if (error.code === 'reauthentication_needed') {
        throw new HttpError(401, 'reauthentication_needed', 'Por segurança, entre de novo antes de trocar a senha.')
      }
      throw new HttpError(400, 'update_failed', 'Não foi possível trocar a senha.')
    }
    return { ok: true }
  },
})
