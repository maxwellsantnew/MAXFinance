/** Cliente HTTP do navegador para as rotas /api do próprio app. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message)
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  /** Não redirecionar para o login em caso de 401 (telas de autenticação). */
  noRedirect?: boolean
}

export async function api<T>(path: string, { method = 'GET', body, noRedirect }: Options = {}): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const err = new ApiError(
      res.status,
      data?.error ?? 'error',
      data?.message ?? (res.status >= 500 ? 'Erro no servidor. Tente novamente.' : 'Não foi possível concluir.'),
      data?.fields,
    )
    if (res.status === 401 && !noRedirect && typeof window !== 'undefined') {
      const next = encodeURIComponent(window.location.pathname + window.location.search)
      window.location.assign(err.code === 'mfa_required' ? `/login?mfa=1&next=${next}` : `/login?next=${next}`)
    }
    throw err
  }
  return data as T
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof TypeError) return 'Sem conexão. Verifique sua internet e tente de novo.'
  return 'Algo deu errado. Tente novamente.'
}
