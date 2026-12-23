import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { AUTH_COOKIE_OPTIONS } from '@/lib/supabase/env'

/** Páginas abertas sem login. */
const PUBLIC_PATHS = new Set(['/login', '/cadastro', '/recuperar-senha', '/privacidade', '/privacidade-app', '/termos', '/offline'])

/**
 * Protege as telas do app: sem sessão válida, redireciona para /login.
 * Também renova o token da sessão (cookies httpOnly) quando necessário.
 * As rotas /api/* fazem a própria verificação e respondem 401.
 */
export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const path = request.nextUrl.pathname
  const isPublic = PUBLIC_PATHS.has(path)

  if (!url || !anonKey) {
    return isPublic ? NextResponse.next() : new NextResponse('Supabase não configurado.', { status: 503 })
  }

  let response = NextResponse.next({ request })
  const supabase = createServerClient(url, anonKey, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, { ...options, ...AUTH_COOKIE_OPTIONS, maxAge: options.maxAge }),
        )
      },
    },
  })

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const redirect = (to: string) => {
    const target = request.nextUrl.clone()
    const [pathname, search] = to.split('?')
    target.pathname = pathname
    target.search = search ? `?${search}` : ''
    const res = NextResponse.redirect(target)
    response.cookies.getAll().forEach((c) => res.cookies.set(c))
    return res
  }

  if (!user) {
    if (isPublic) return response
    const next = encodeURIComponent(path + request.nextUrl.search)
    return redirect(`/login?next=${next}`)
  }

  // Com 2FA ativo, a sessão precisa do código antes de abrir o app.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  const mfaPending = aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2'
  if (mfaPending && path !== '/login' && !isPublic) {
    return redirect(`/login?mfa=1&next=${encodeURIComponent(path)}`)
  }
  if (!mfaPending && (path === '/login' || path === '/cadastro')) {
    return redirect('/')
  }
  return response
}

export const config = {
  matcher: [
    '/((?!api/|_next/static|_next/image|favicon\\.ico|icons/|manifest\\.webmanifest|sw\\.js|swe-worker.*|robots\\.txt|.*\\.(?:png|svg|ico|jpg|jpeg|webp|woff2?|js|css|txt|xml|json)$).*)',
  ],
}
