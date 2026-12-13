import Link from 'next/link'
import { useEffect, useId, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LogOut, MonitorSmartphone } from 'lucide-react'
import Field from '@/components/ui/Field'
import { api, errorMessage } from '@/lib/api/client'
import { wipeOfflineDataOnLogout } from '@/lib/offline/cache'
import { qk, useSession } from '@/lib/queries'
import { useUI } from '@/lib/store'
import { profileUpdateSchema } from '@/lib/validation'

export default function SettingsView() {
  const ids = useId()
  const qc = useQueryClient()
  const session = useSession()
  const toast = useUI((s) => s.toast)
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setName(session.data?.profile?.display_name ?? '')
  }, [session.data?.profile?.display_name])

  const saveName = async () => {
    const check = profileUpdateSchema.safeParse({ display_name: name })
    if (!check.success) return setNameError(check.error.issues[0].message)
    setNameError(null)
    setSaving(true)
    try {
      await api('/api/profile', { method: 'PATCH', body: check.data })
      await qc.invalidateQueries({ queryKey: qk.session })
      toast('Nome atualizado.')
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setSaving(false)
    }
  }

  const logout = async (scope: 'local' | 'global') => {
    // Antes de sair: envia a fila offline e apaga a cópia guardada neste aparelho.
    await wipeOfflineDataOnLogout(session.data?.user.id).catch(() => {})
    try {
      await api('/api/auth/logout', { method: 'POST', body: { scope } })
    } finally {
      qc.clear()
      window.location.assign('/login')
    }
  }

  return (
    <div className="page settings-page">
      <h1 className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>Configurações</h1>

      <section className="glass rounded-2xl p-4 space-y-4" aria-labelledby="perfil">
        <h2 id="perfil" className="section-title">Perfil</h2>
        <Field label="Seu nome" htmlFor={`${ids}-name`} error={nameError ?? undefined}>
          <div className="flex gap-2">
            <input id={`${ids}-name`} className="fin-input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            <button type="button" className="btn-primary px-4" onClick={saveName} disabled={saving}>Salvar</button>
          </div>
        </Field>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>E-mail: {session.data?.user.email}</p>
      </section>

      <section className="glass rounded-2xl p-4 space-y-3" aria-labelledby="seguranca">
        <h2 id="seguranca" className="section-title">Segurança</h2>
        <Link href="/redefinir-senha" className="btn-ghost w-full block text-center">Trocar senha</Link>
        <button type="button" className="btn-ghost w-full flex items-center justify-center gap-2" onClick={() => logout('local')}>
          <LogOut size={16} aria-hidden /> Sair deste aparelho
        </button>
        <button type="button" className="btn-ghost w-full flex items-center justify-center gap-2" onClick={() => logout('global')}>
          <MonitorSmartphone size={16} aria-hidden /> Sair de todos os aparelhos
        </button>
      </section>
    </div>
  )
}
