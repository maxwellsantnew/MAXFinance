import type { APIRequestContext, Browser, BrowserContextOptions } from '@playwright/test'

export const BASE = 'http://localhost:3000'
export const PASSWORD = 'senhaDeTeste123'

/** Requisição JSON usando a sessão (cookies) do contexto do navegador. */
export async function apiCall<T = unknown>(
  request: APIRequestContext,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<T> {
  const res = await request.fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: BASE },
    data: data === undefined ? undefined : JSON.stringify(data),
  })
  if (!res.ok()) throw new Error(`${method} ${path} -> ${res.status()} ${await res.text()}`)
  return res.status() === 204 ? (undefined as T) : ((await res.json()) as T)
}

export function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@e2e.test`
}

/** Cria um usuário (cadastro com aceite dos termos) e devolve o contexto já logado. */
export async function signupNewUser(browser: Browser, name: string, options: BrowserContextOptions = {}) {
  const email = uniqueEmail(name.toLowerCase().replace(/\W/g, ''))
  const context = await browser.newContext(options)
  await apiCall(context.request, 'POST', '/api/auth/signup', { name, email, password: PASSWORD, acceptTerms: true })
  return { context, email }
}
