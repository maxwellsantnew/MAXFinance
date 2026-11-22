import Link from 'next/link'
import { useId, useState, type FormEvent } from 'react'
import AuthLayout from '@/components/auth/AuthLayout'
import Field from '@/components/ui/Field'
import { api, errorMessage } from '@/lib/api/client'
import { emailSchema } from '@/lib/validation'

export default function RecoverPage() {
  const id = useId()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const check = emailSchema.safeParse(email.trim())
    if (!check.success) return setError(check.error.issues[0].message)
    setBusy(true)
    setError(null)
    try {
      await api('/api/auth/recover', { method: 'POST', body: { email: check.data }, noRedirect: true })
      setSent(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Recuperar senha" subtitle="Enviaremos um link para você criar uma nova senha.">
      {sent ? (
        <p className="text-sm text-center" role="status" style={{ color: 'var(--text-secondary)' }}>
          Se existir uma conta com esse e-mail, você vai receber o link em alguns minutos. Confira também o spam.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="E-mail" htmlFor={id} error={error ?? undefined}>
            <input id={id} type="email" className="fin-input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <button type="submit" className="btn-primary w-full py-3" disabled={busy}>{busy ? 'Enviando…' : 'Enviar link'}</button>
        </form>
      )}
      <p className="mt-6 text-center text-sm"><Link href="/login" className="underline" style={{ color: 'var(--text-secondary)' }}>Voltar para o login</Link></p>
    </AuthLayout>
  )
}
