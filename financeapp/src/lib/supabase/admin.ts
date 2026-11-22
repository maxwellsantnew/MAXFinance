import { createClient } from '@supabase/supabase-js'
import { supabaseEnv } from './env'

/**
 * Cliente com a service role: IGNORA o RLS. Use só no servidor e só para
 * operações administrativas (excluir conta, registrar aceite dos termos).
 * A chave SUPABASE_SERVICE_ROLE_KEY nunca pode ter o prefixo NEXT_PUBLIC_.
 */
export function createSupabaseAdminClient() {
  if (typeof window !== 'undefined') {
    throw new Error('O cliente administrativo só pode ser usado no servidor')
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY não configurada')
  const { url } = supabaseEnv()
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}
