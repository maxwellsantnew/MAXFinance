import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useId, useState, type FormEvent } from 'react'
import AuthLayout from '@/components/auth/AuthLayout'
import Field from '@/components/ui/Field'
import { api, errorMessage } from '@/lib/api/client'
import { isNativeApp } from '@/lib/native'
import { loginSchema, totpCodeSchema } from '@/lib/validation'

const ERRORS: Record<string, string> = {
  link: 'O link é inválido ou expirou. Peça um novo.',
  oauth: 'Não foi possível entrar com o Google. Tente de novo.',
}

/** Só caminhos do próprio app: bloqueia "//site.com" e caminhos com barra invertida (o navegador troca por /). */
function safeNext(value: unknown) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : '/'
}

export default function LoginPage() {
  const router = useRouter()
  const ids = useId()
  const [step, setStep] = useState<'password' | 'mfa'>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [factorId, setFactorId] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const next = safeNext(router.query.next)
  // O Google bloqueia o login dentro de WebView, então no app de celular o botão fica escondido.
  const [inNativeApp, setInNativeApp] = useState(false)
  useEffect(() => setInNativeApp(isNativeApp()), [])
  const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === 'true' && !inNativeApp

  useEffect(() => {
    if (!router.isReady) return
    const erro = router.query.erro
    if (typeof erro === 'string' && ERRORS[erro]) setError(ERRORS[erro])
    if (router.query.mfa === '1') {
      api<{ mfa: { factorId: string | null }; mfaPending: boolean }>('/api/auth/session', { noRedirect: true })
        .then((s) => {
          if (s.mfaPending && s.mfa.factorId) {
            setFactorId(s.mfa.factorId)
            setStep('mfa')
          }
        })
        .catch(() => undefined)
    }
  }, [router.isReady, router.query])

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault()
    const check = loginSchema.safeParse({ email: email.trim(), password })
    if (!check.success) return setError(check.error.issues[0].message)
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ mfaRequired: boolean; factorId: string | null }>('/api/auth/login', {
        method: 'POST', body: check.data, noRedirect: true,
      })
      if (res.mfaRequired && res.factorId) {
        setFactorId(res.factorId)
        setStep('mfa')
      } else {
        window.location.assign(next)
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const submitCode = async (e: FormEvent) => {
    e.preventDefault()
    const check = totpCodeSchema.safeParse(code.trim())
    if (!check.success || !factorId) return setError(check.success ? 'Tente entrar de novo.' : check.error.issues[0].message)
    setBusy(true)
    setError(null)
    try {
      await api('/api/auth/mfa/verify', { method: 'POST', body: { factorId, code: check.data }, noRedirect: true })
      window.location.assign(next)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (step === 'mfa') {
    return (
      <AuthLayout title="Verificação em duas etapas" subtitle="Digite o código de 6 números do seu app autenticador.">
        <form onSubmit={submitCode} className="space-y-4" noValidate>
          <Field label="Código" htmlFor={`${ids}-code`} error={error ?? undefined}>
            <input id={`${ids}-code`} className="fin-input text-center tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code"
              maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
          </Field>
          <button type="submit" className="btn-primary w-full py-3" disabled={busy}>{busy ? 'Verificando…' : 'Entrar'}</button>
          <button type="button" className="btn-ghost w-full"
            onClick={() => api('/api/auth/logout', { method: 'POST', body: {}, noRedirect: true }).finally(() => window.location.assign('/login'))}>
            Usar outra conta
          </button>
        </form>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Entrar no FinanceAI" subtitle="Seus dados ficam salvos na sua conta, em qualquer aparelho.">
      <form onSubmit={submitPassword} className="space-y-4" noValidate>
        <Field label="E-mail" htmlFor={`${ids}-email`}>
          <input id={`${ids}-email`} type="email" className="fin-input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Senha" htmlFor={`${ids}-password`}>
          <input id={`${ids}-password`} type="password" className="fin-input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        {error && <p role="alert" className="field-error">{error}</p>}
        {router.query.conta === 'excluida' && !error && (
          <p role="status" className="field-hint">Sua conta e todos os seus dados foram excluídos.</p>
        )}
        <button type="submit" className="btn-primary w-full py-3" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
      {googleEnabled && (
        <button type="button" className="btn-ghost w-full mt-3 flex items-center justify-center gap-2"
          onClick={() => window.location.assign('/api/auth/oauth/google')}>
          <span aria-hidden>G</span> Entrar com Google
        </button>
      )}
      <div className="mt-6 space-y-2 text-center text-sm">
        <p><Link href="/recuperar-senha" className="underline" style={{ color: 'var(--text-secondary)' }}>Esqueci minha senha</Link></p>
        <p style={{ color: 'var(--text-secondary)' }}>Não tem conta? <Link href="/cadastro" className="underline text-blue-300">Criar conta</Link></p>
      </div>
    </AuthLayout>
  )
}
