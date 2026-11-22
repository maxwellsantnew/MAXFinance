import type { NextApiRequest, NextApiResponse } from 'next'
import type { PostgrestError, User } from '@supabase/supabase-js'
import { z } from 'zod'
import { createSupabaseServerClient, type ServerSupabase } from '@/lib/supabase/server'

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message)
  }
}

export interface ApiContext {
  req: NextApiRequest
  res: NextApiResponse
  supabase: ServerSupabase
  /** Usuário autenticado (validado no servidor do Supabase Auth). */
  user: User
}

export interface PublicApiContext extends Omit<ApiContext, 'user'> {
  user: User | null
}

interface Options {
  /** 'required' (padrão): 401 sem login. 'none': rotas de login/cadastro. */
  auth?: 'required' | 'none'
  /** Permite sessão AAL1 mesmo com 2FA ativo (rotas para concluir o 2FA e sair). */
  allowPendingMfa?: boolean
}

type Handler<C> = (ctx: C) => Promise<unknown> | unknown

/** Converte erro do PostgREST/Postgres em resposta genérica (sem vazar detalhes). */
export function dbError(error: Pick<PostgrestError, 'code'>): HttpError {
  switch (error.code) {
    case '23503':
      return new HttpError(409, 'in_use', 'Este item está em uso ou faz referência a algo que não existe mais.')
    case '23505':
      return new HttpError(409, 'duplicate', 'Este item já existe.')
    case '23514':
    case '23502':
    case '22P02':
    case '22007':
    case '22008':
    case '22023':
      return new HttpError(400, 'invalid', 'Dados inválidos.')
    case 'P0002':
    case 'PGRST116':
      return new HttpError(404, 'not_found', 'Item não encontrado.')
    case 'P0001':
      return new HttpError(409, 'conflict', 'Essa operação não é possível no estado atual.')
    case '42501':
      return new HttpError(403, 'forbidden', 'Acesso negado.')
    default:
      return new HttpError(500, 'internal', 'Erro interno. Tente novamente.')
  }
}

/** Lança HttpError se a consulta falhou; devolve os dados caso contrário. */
export function unwrap<T>(result: { data: T | null; error: PostgrestError | null }): T {
  if (result.error) throw dbError(result.error)
  return result.data as T
}

/** Valida o corpo/consulta com zod; erro vira 400 com mensagens por campo. */
export function parse<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const fields: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_'
    fields[key] ??= issue.message
  }
  throw new HttpError(400, 'validation', Object.values(fields)[0] ?? 'Dados inválidos.', fields)
}

export function notFound(): never {
  throw new HttpError(404, 'not_found', 'Item não encontrado.')
}

/** Defesa contra CSRF: requisições que alteram dados precisam vir do próprio site. */
function isCrossSite(req: NextApiRequest): boolean {
  const site = req.headers['sec-fetch-site']
  if (site && site !== 'same-origin' && site !== 'none') return true
  const origin = req.headers.origin
  if (!origin) return false
  try {
    return new URL(origin).host !== req.headers.host
  } catch {
    return true
  }
}

function sendError(res: NextApiResponse, err: unknown, route: string) {
  if (err instanceof HttpError) {
    if (err.status >= 500) console.error(`[api] ${route} ${err.code}`)
    return res.status(err.status).json({ error: err.code, message: err.message, fields: err.fields })
  }
  // Nunca registrar corpo da requisição nem dados do usuário.
  const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : 'unknown'
  console.error(`[api] ${route} erro inesperado (${code})`)
  return res.status(500).json({ error: 'internal', message: 'Erro interno. Tente novamente.' })
}

export function apiRoute(handlers: Partial<Record<Method, Handler<ApiContext>>>, options?: Options & { auth?: 'required' }): (req: NextApiRequest, res: NextApiResponse) => Promise<void>
export function apiRoute(handlers: Partial<Record<Method, Handler<PublicApiContext>>>, options: Options & { auth: 'none' }): (req: NextApiRequest, res: NextApiResponse) => Promise<void>
export function apiRoute(
  handlers: Partial<Record<Method, Handler<ApiContext> | Handler<PublicApiContext>>>,
  options: Options = {},
) {
  const authMode = options.auth ?? 'required'

  return async function handler(req: NextApiRequest, res: NextApiResponse) {
    const route = req.url?.split('?')[0] ?? ''
    // Dados financeiros nunca vão para cache (navegador, proxy ou service worker).
    res.setHeader('Cache-Control', 'no-store, max-age=0')

    const method = (req.method ?? 'GET').toUpperCase() as Method
    const fn = handlers[method]
    if (!fn) {
      res.setHeader('Allow', Object.keys(handlers).join(', '))
      return void res.status(405).json({ error: 'method_not_allowed', message: 'Método não permitido.' })
    }

    if (method !== 'GET') {
      if (isCrossSite(req)) {
        return void res.status(403).json({ error: 'forbidden', message: 'Origem não permitida.' })
      }
      const type = req.headers['content-type'] ?? ''
      if (req.headers['content-length'] && req.headers['content-length'] !== '0' && !type.includes('application/json')) {
        return void res.status(415).json({ error: 'unsupported_media_type', message: 'Envie JSON.' })
      }
    }

    try {
      const supabase = createSupabaseServerClient(req, res)
      let user: User | null = null

      if (authMode === 'required') {
        const { data, error } = await supabase.auth.getUser()
        if (error || !data.user) {
          return void res.status(401).json({ error: 'unauthenticated', message: 'Faça login para continuar.' })
        }
        user = data.user
        if (!options.allowPendingMfa) {
          const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
          if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
            return void res.status(401).json({ error: 'mfa_required', message: 'Confirme o código do autenticador.' })
          }
        }
      }

      const result = await (fn as Handler<PublicApiContext>)({ req, res, supabase, user })
      if (res.headersSent) return
      if (result === undefined) return void res.status(204).end()
      return void res.status(200).json(result)
    } catch (err) {
      if (!res.headersSent) sendError(res, err, route)
    }
  }
}

/** Lê um parâmetro de rota/consulta como string única. */
export function queryParam(req: NextApiRequest, name: string): string | undefined {
  const v = req.query[name]
  return Array.isArray(v) ? v[0] : v
}

/** URL pública do app, para links de e-mail e redirecionamentos. */
export function appUrl(req: NextApiRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL
  if (configured) return configured.replace(/\/$/, '')
  const proto = (req.headers['x-forwarded-proto'] as string) ?? 'http'
  return `${proto}://${req.headers.host}`
}

/** Só aceita redirecionar para caminhos internos (evita open redirect). */
export function safeNextPath(next: unknown, fallback = '/'): string {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) {
    return fallback
  }
  return next
}
