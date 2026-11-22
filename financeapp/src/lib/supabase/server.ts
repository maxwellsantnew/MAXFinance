import { createServerClient, serializeCookieHeader } from '@supabase/ssr'
import type { IncomingMessage, ServerResponse } from 'http'
import { AUTH_COOKIE_OPTIONS, supabaseEnv } from './env'

type Req = IncomingMessage & { cookies: Partial<Record<string, string>> }

function appendSetCookie(res: ServerResponse, cookies: string[]) {
  const current = res.getHeader('Set-Cookie')
  const list = Array.isArray(current) ? current : current ? [String(current)] : []
  res.setHeader('Set-Cookie', [...list, ...cookies])
}

/**
 * Cliente Supabase do lado do servidor (API routes e getServerSideProps).
 * Usa a sessão do usuário guardada em cookie httpOnly, então todas as consultas
 * passam pelo RLS do Postgres como aquele usuário.
 */
export function createSupabaseServerClient(req: Req, res: ServerResponse) {
  const { url, anonKey } = supabaseEnv()
  return createServerClient(url, anonKey, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return Object.entries(req.cookies).map(([name, value]) => ({ name, value: value ?? '' }))
      },
      setAll(cookiesToSet) {
        if (res.headersSent) return
        appendSetCookie(
          res,
          cookiesToSet.map(({ name, value, options }) =>
            serializeCookieHeader(name, value, { ...options, ...AUTH_COOKIE_OPTIONS, maxAge: options.maxAge }),
          ),
        )
      },
    },
  })
}

export type ServerSupabase = ReturnType<typeof createSupabaseServerClient>
