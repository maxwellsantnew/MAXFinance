import Link from 'next/link'
import { useId, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, errorMessage } from '@/lib/api/client'
import { wipeOfflineDataOnLogout } from '@/lib/offline/cache'
import { qk } from '@/lib/queries'

/** Pede o aceite quando a conta ainda não aceitou a versão atual dos termos. */
export default function TermsGate() {
  const qc = useQueryClient()
  const checkboxId = useId()
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const accept = async () => {
    setBusy(true)
    setError(null)
    try {
      await api('/api/profile/terms', { method: 'POST' })
      await qc.invalidateQueries({ queryKey: qk.session })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: 'var(--bg)' }}>
      <div className="w-full max-w-md glass rounded-3xl p-6 space-y-4" role="dialog" aria-modal="true" aria-labelledby="terms-title">
        <h1 id="terms-title" className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
          Termos de Uso e Privacidade
        </h1>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Para usar o FinanceAI, leia e aceite os{' '}
          <Link href="/termos" className="underline" target="_blank">Termos de Uso</Link> e a{' '}
          <Link href="/privacidade" className="underline" target="_blank">Política de Privacidade</Link>.
          Eles explicam quais dados guardamos, para quê e como você pode exportá-los ou excluí-los.
        </p>
        <div className="flex items-start gap-3">
          <input id={checkboxId} type="checkbox" className="mt-1 h-5 w-5" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          <label htmlFor={checkboxId} className="text-sm">
            Li e aceito os Termos de Uso e a Política de Privacidade
          </label>
        </div>
        {error && <p role="alert" className="field-error">{error}</p>}
        <button type="button" className="btn-primary w-full" disabled={!accepted || busy} onClick={accept}>
          {busy ? 'Salvando…' : 'Continuar'}
        </button>
        <button
          type="button"
          className="btn-ghost w-full"
          onClick={() =>
            wipeOfflineDataOnLogout()
              .then(() => api('/api/auth/logout', { method: 'POST', body: {} }))
              .finally(() => window.location.assign('/login'))
          }
        >
          Sair
        </button>
      </div>
    </div>
  )
}
