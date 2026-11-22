import Link from 'next/link'
import { useId, useState, type FormEvent } from 'react'
import AuthLayout from '@/components/auth/AuthLayout'
import Field from '@/components/ui/Field'
import { api, ApiError, errorMessage } from '@/lib/api/client'
import { signupSchema } from '@/lib/validation'

export default function SignupPage() {
  const ids = useId()
  const id = (n: string) => `${ids}-${n}`
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [accept, setAccept] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const payload = { name: name.trim(), email: email.trim(), password, acceptTerms: accept }
    const check = signupSchema.safeParse(payload)
    if (!check.success) {
      const f: Record<string, string> = {}
      for (const i of check.error.issues) f[String(i.path[0])] ??= i.message
      return setErrors(f)
    }
    setBusy(true)
    setErrors({})
    try {
      const res = await api<{ needsConfirmation: boolean }>('/api/auth/signup', { method: 'POST', body: check.data, noRedirect: true })
      if (res.needsConfirmation) setSentTo(check.data.email)
      else window.location.assign('/')
    } catch (err) {
      setErrors({ ...(err instanceof ApiError ? err.fields : {}), _: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  if (sentTo) {
    return (
      <AuthLayout title="Confirme seu e-mail">
        <p className="text-sm text-center" style={{ color: 'var(--text-secondary)' }}>
          Enviamos um link de confirmação para <strong>{sentTo}</strong>. Abra o e-mail e toque no link para ativar sua conta.
        </p>
        <Link href="/login" className="btn-primary w-full block text-center mt-6">Ir para o login</Link>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Criar conta" subtitle="Controle financeiro com seus dados salvos com segurança.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Como quer ser chamado?" htmlFor={id('name')} error={errors.name}>
          <input id={id('name')} className="fin-input" autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name || undefined} />
        </Field>
        <Field label="E-mail" htmlFor={id('email')} error={errors.email}>
          <input id={id('email')} type="email" className="fin-input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email || undefined} />
        </Field>
        <Field label="Senha" htmlFor={id('password')} error={errors.password} hint="Pelo menos 8 caracteres, com letras e números.">
          <input id={id('password')} type="password" className="fin-input" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password || undefined} />
        </Field>
        <div>
          <div className="flex items-start gap-3">
            <input id={id('terms')} type="checkbox" className="mt-1 h-5 w-5 flex-shrink-0" checked={accept} onChange={(e) => setAccept(e.target.checked)}
              aria-invalid={!!errors.acceptTerms || undefined} aria-describedby={errors.acceptTerms ? `${id('terms')}-error` : undefined} />
            <label htmlFor={id('terms')} className="text-sm">
              Li e aceito os <Link href="/termos" target="_blank" className="underline text-blue-300">Termos de Uso</Link> e a{' '}
              <Link href="/privacidade" target="_blank" className="underline text-blue-300">Política de Privacidade</Link>
            </label>
          </div>
          {errors.acceptTerms && <p id={`${id('terms')}-error`} role="alert" className="field-error">{errors.acceptTerms}</p>}
        </div>
        {errors._ && <p role="alert" className="field-error">{errors._}</p>}
        <button type="submit" className="btn-primary w-full py-3" disabled={busy}>{busy ? 'Criando…' : 'Criar conta'}</button>
      </form>
      <p className="mt-6 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
        Já tem conta? <Link href="/login" className="underline text-blue-300">Entrar</Link>
      </p>
    </AuthLayout>
  )
}
