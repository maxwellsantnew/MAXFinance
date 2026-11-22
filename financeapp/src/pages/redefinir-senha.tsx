import { useId, useState, type FormEvent } from 'react'
import AuthLayout from '@/components/auth/AuthLayout'
import Field from '@/components/ui/Field'
import { api, errorMessage } from '@/lib/api/client'
import { passwordSchema } from '@/lib/validation'

export default function ResetPasswordPage() {
  const ids = useId()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const check = passwordSchema.safeParse(password)
    if (!check.success) return setError(check.error.issues[0].message)
    if (password !== confirm) return setError('As senhas não são iguais.')
    setBusy(true)
    setError(null)
    try {
      await api('/api/auth/update-password', { method: 'POST', body: { password } })
      window.location.assign('/')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Nova senha" subtitle="Pelo menos 8 caracteres, com letras e números.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nova senha" htmlFor={`${ids}-p`}>
          <input id={`${ids}-p`} type="password" className="fin-input" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Repita a nova senha" htmlFor={`${ids}-c`} error={error ?? undefined}>
          <input id={`${ids}-c`} type="password" className="fin-input" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <button type="submit" className="btn-primary w-full py-3" disabled={busy}>{busy ? 'Salvando…' : 'Salvar nova senha'}</button>
      </form>
    </AuthLayout>
  )
}
