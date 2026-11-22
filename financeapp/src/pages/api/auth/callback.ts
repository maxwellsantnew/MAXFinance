import { apiRoute, queryParam, safeNextPath } from '@/lib/api/route'

/** Retorno do login com Google (PKCE): troca o código pela sessão. */
export default apiRoute(
  {
    async GET({ req, res, supabase }) {
      const code = queryParam(req, 'code')
      const next = safeNextPath(queryParam(req, 'next'))
      if (!code) return res.redirect(303, '/login?erro=oauth')
      const { error } = await supabase.auth.exchangeCodeForSession(code)
      res.redirect(303, error ? '/login?erro=oauth' : next)
    },
  },
  { auth: 'none' },
)
