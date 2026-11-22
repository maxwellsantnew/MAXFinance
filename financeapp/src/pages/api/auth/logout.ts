import { z } from 'zod'
import { apiRoute, parse } from '@/lib/api/route'

const schema = z.object({ scope: z.enum(['local', 'global']).default('local') })

export default apiRoute(
  {
    async POST({ req, supabase }) {
      const { scope } = parse(schema, req.body ?? {})
      // 'global' encerra a sessão em todos os aparelhos (revoga todos os refresh tokens).
      await supabase.auth.signOut({ scope })
      return { ok: true }
    },
  },
  { auth: 'none' },
)
