import Link from 'next/link'
import { useEffect, useId, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Download, LogOut, MonitorSmartphone, Trash2 } from 'lucide-react'
import Field from '@/components/ui/Field'
import Modal from '@/components/ui/Modal'
import { api, errorMessage } from '@/lib/api/client'
import { todayLocal } from '@/lib/dates'
import { isNativeApp } from '@/lib/native'
import { clearOfflineData, wipeOfflineDataOnLogout } from '@/lib/offline/cache'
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

  const [exporting, setExporting] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [password, setPassword] = useState('')
  const [deleteErrors, setDeleteErrors] = useState<Record<string, string>>({})
  const [deleting, setDeleting] = useState(false)

  const exportData = async () => {
    if (isNativeApp()) {
      toast('Para baixar seus dados, abra o MAXFinance pelo navegador e use este mesmo botão.', 'info')
      return
    }
    setExporting(true)
    try {
      const data = await api<unknown>('/api/profile/export')
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `maxfinance-meus-dados-${todayLocal()}.json`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setExporting(false)
    }
  }

  const deleteAccount = async () => {
    if (confirmText.trim() !== 'EXCLUIR') return setDeleteErrors({ confirm: 'Digite EXCLUIR para confirmar.' })
    setDeleteErrors({})
    setDeleting(true)
    try {
      await api('/api/profile', { method: 'DELETE', body: { confirm: 'EXCLUIR', password: password || undefined } })
      await clearOfflineData().catch(() => {})
      qc.clear()
      window.location.assign('/login?conta=excluida')
    } catch (e) {
      const fields = (e as { fields?: Record<string, string> }).fields
      if (fields) setDeleteErrors(fields)
      else toast(errorMessage(e), 'error')
      setDeleting(false)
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

      <section className="glass rounded-2xl p-4 space-y-3" aria-labelledby="dados">
        <h2 id="dados" className="section-title">Seus dados</h2>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Pela LGPD, você pode baixar uma cópia de tudo o que guardamos ou excluir sua conta.{' '}
          <Link href="/privacidade" className="underline">Política de Privacidade</Link>
        </p>
        <button type="button" className="btn-ghost w-full flex items-center justify-center gap-2" onClick={exportData} disabled={exporting}>
          <Download size={16} aria-hidden /> {exporting ? 'Preparando…' : 'Baixar meus dados'}
        </button>
        <button type="button" className="btn-danger w-full flex items-center justify-center gap-2" onClick={() => setDeleteOpen(true)}>
          <Trash2 size={16} aria-hidden /> Excluir minha conta
        </button>
      </section>

      <Modal
        open={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        title="Excluir minha conta"
        footer={
          <button type="button" className="btn-danger w-full py-3" onClick={deleteAccount} disabled={deleting}>
            {deleting ? 'Excluindo…' : 'Excluir conta e todos os dados'}
          </button>
        }
      >
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Isso apaga para sempre sua conta, contas bancárias, cartões, contas fixas e lançamentos. Não dá para desfazer.
          Se quiser, baixe seus dados antes.
        </p>
        <Field label="Sua senha" htmlFor={`${ids}-pwd`} error={deleteErrors.password} hint="Se você entra só com Google, deixe em branco.">
          <input id={`${ids}-pwd`} type="password" className="fin-input" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} aria-invalid={!!deleteErrors.password || undefined} />
        </Field>
        <Field label="Digite EXCLUIR para confirmar" htmlFor={`${ids}-confirm`} error={deleteErrors.confirm}>
          <input id={`${ids}-confirm`} className="fin-input" autoCapitalize="characters" value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)} aria-invalid={!!deleteErrors.confirm || undefined} />
        </Field>
      </Modal>
    </div>
  )
}
