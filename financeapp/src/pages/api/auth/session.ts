import { apiRoute } from '@/lib/api/route'
import { TERMS_VERSION } from '@/lib/legal'
import type { Profile, SessionInfo } from '@/lib/types'

export default apiRoute(
  {
    async GET({ supabase, user }): Promise<SessionInfo & { mfaPending: boolean }> {
      const [{ data: aal }, { data: factors }] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ])
      const mfaPending = aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2'
      const verified = factors?.totp.find((f) => f.status === 'verified') ?? null

      let profile: Profile | null = null
      if (!mfaPending) {
        const { data } = await supabase
          .from('profiles')
          .select('user_id, display_name, terms_version, accepted_terms_at, ai_consent_at, legacy_imported_at')
          .eq('user_id', user.id)
          .maybeSingle()
        profile = data as Profile | null
      }

      return {
        user: { id: user.id, email: user.email ?? null },
        profile,
        mfa: { enabled: !!verified, factorId: verified?.id ?? null },
        mfaPending,
        termsUpToDate: !!profile?.accepted_terms_at && profile.terms_version === TERMS_VERSION,
      }
    },
  },
  { allowPendingMfa: true },
)
