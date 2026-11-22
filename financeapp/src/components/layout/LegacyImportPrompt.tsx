import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, ApiError, errorMessage } from '@/lib/api/client'
import { clearLegacyData, hasLegacyData, readLegacyData } from '@/lib/legacy-decrypt'
import { useUI } from '@/lib/store'
import Modal from '@/components/ui/Modal'

const DISMISS_KEY = 'financeai-import-dismissed'

interface ImportResult {
  counts: { accounts: number; cards: number; bills: number; transactions: number }
  notes: string[]
}

/**
 * Se este aparelho ainda tem dados da versão antiga (localStorage), oferece
 * importá-los para a conta. O localStorage só é apagado depois que o servidor
 * confirma que gravou tudo.
 */
export default function LegacyImportPrompt({ alreadyImported }: { alreadyImported: boolean }) {
  const qc = useQueryClient()
  const toast = useUI((s) => s.toast)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  useEffect(() => {
    let dismissed = false
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      // sessionStorage indisponível (modo privado): mostra o aviso mesmo assim
    }
    if (hasLegacyData() && !dismissed) setOpen(true)
  }, [])

  const later = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // ignorado
    }
    setOpen(false)
  }

  const discard = () => {
    clearLegacyData()
    setOpen(false)
    toast('Dados antigos removidos deste aparelho.', 'info')
  }

  const runImport = async () => {
    setBusy(true)
    setError(null)
    try {
      const data = await readLegacyData()
      if (!data) throw new Error('unreadable')
      const res = await api<ImportResult>('/api/import', { method: 'POST', body: { data } })
      clearLegacyData()
      setResult(res)
      qc.invalidateQueries()
    } catch (e) {
      if (e instanceof ApiError && e.code === 'already_imported') {
        setError('Você já importou dados antigos antes. Pode descartar os dados deste aparelho.')
      } else if (e instanceof Error && e.message === 'unreadable') {
        setError('Não conseguimos ler os dados antigos deste aparelho.')
      } else {
        setError(errorMessage(e))
      }
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null

  if (result) {
    return (
      <Modal
        open
        onClose={() => setOpen(false)}
        title="Dados importados"
        footer={<button type="button" className="btn-primary w-full" onClick={() => setOpen(false)}>Pronto</button>}
      >
        <p className="text-sm">
          Importamos {result.counts.accounts} conta(s), {result.counts.cards} cartão(ões), {result.counts.bills} conta(s)
          fixa(s) e {result.counts.transactions} lançamento(s). Os dados antigos foram apagados deste aparelho.
        </p>
        {result.notes.map((n) => (
          <p key={n} className="text-xs" style={{ color: 'var(--text-secondary)' }}>• {n}</p>
        ))}
      </Modal>
    )
  }

  return (
    <Modal
      open
      onClose={later}
      title="Dados da versão antiga"
      footer={
        <div className="space-y-2">
          {!alreadyImported && (
            <button type="button" className="btn-primary w-full" onClick={runImport} disabled={busy}>
              {busy ? 'Importando…' : 'Importar meus dados deste aparelho'}
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-ghost" onClick={later}>Agora não</button>
            <button type="button" className="btn-ghost" onClick={discard}>Descartar</button>
          </div>
        </div>
      }
    >
      <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
        Encontramos dados salvos neste aparelho pela versão anterior do app. Agora seus dados ficam na sua conta,
        no servidor, e aparecem em qualquer aparelho.
        {alreadyImported
          ? ' Sua conta já recebeu uma importação antes, então estes dados não podem ser importados de novo.'
          : ' Quer trazê-los para a sua conta?'}
      </p>
      {error && <p role="alert" className="field-error">{error}</p>}
    </Modal>
  )
}
