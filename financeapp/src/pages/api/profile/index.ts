import { apiRoute, parse, unwrap } from '@/lib/api/route'
import { profileUpdateSchema } from '@/lib/validation'

export default apiRoute({
  async PATCH({ req, supabase, user }) {
    const input = parse(profileUpdateSchema, req.body)
    return unwrap(
      await supabase.from('profiles').update(input).eq('user_id', user.id).select('display_name').single(),
    )
  },
})
