import { apiRoute, HttpError } from '@/lib/api/route'

export default apiRoute({
  async POST({ supabase }) {
    // Remove tentativas anteriores não concluídas.
    const { data: factors } = await supabase.auth.mfa.listFactors()
    for (const f of factors?.all ?? []) {
      if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id })
    }
    if (factors?.totp.some((f) => f.status === 'verified')) {
      throw new HttpError(409, 'already_enabled', 'A verificação em duas etapas já está ativa.')
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Autenticador ${Date.now()}` })
    if (error || !data) throw new HttpError(400, 'enroll_failed', 'Não foi possível iniciar o 2FA. Tente novamente.')
    return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret }
  },
})
