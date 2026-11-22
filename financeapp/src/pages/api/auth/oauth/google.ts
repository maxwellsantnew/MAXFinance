import { apiRoute, appUrl } from '@/lib/api/route'

export default apiRoute(
  {
    async GET({ req, res, supabase }) {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${appUrl(req)}/api/auth/callback?next=/`, skipBrowserRedirect: true },
      })
      if (error || !data.url) return res.redirect(303, '/login?erro=oauth')
      res.redirect(303, data.url)
    },
  },
  { auth: 'none' },
)
