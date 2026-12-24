import { useCallback, useId, useMemo, useState } from 'react'
import { ArchiveRestore, FileCheck2, FileClock, FileLock2, FileWarning, HardDriveDownload, type LucideIcon } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import type { VaultData } from '@/lib/engine/schema'
import { errorMessage } from '@/lib/errors'
import { useUpdateSettings } from '@/lib/queries'
import { useUI } from '@/lib/store'
import { change, useVaultState } from '@/lib/vault/client'
import { backupInfo, formatMoment, plural, type BackupState } from './backup-status'
import CreateBackup from './CreateBackup'
import { replaceAll } from './open-file'
import RestoreBackup, { type RestoreSource } from './RestoreBackup'
import VerifyBackup from './VerifyBackup'

type Dialog = 'create' | 'verify' | 'restore'
const TITLES: Record<Dialog, string> = { create: 'Criar cópia', verify: 'Conferir cópia', restore: 'Restaurar cópia' }

const REMIND_EVERY = [7, 15, 30, 60, 90]

const LOOK: Record<BackupState, { icon: LucideIcon; tone: string }> = {
  none: { icon: FileWarning, tone: 'sec-tone-warning' },
  unverified: { icon: FileLock2, tone: 'sec-tone-warning' },
  verified: { icon: FileCheck2, tone: 'sec-tone-ok' },
  old: { icon: FileClock, tone: 'sec-tone-warning' },
}

function describe(data: VaultData): { state: BackupState; title: string; text: string } {
  const { state, days, expired, added } = backupInfo(data)
  const { backup } = data
  if (!backup) {
    return { state, title: 'Você ainda não tem uma cópia', text: 'Seus dados estão só neste aparelho. Se ele sumir ou quebrar, uma cópia guardada em outro lugar traz tudo de volta.' }
  }
  const content = plural(backup.transactions, 'lançamento', 'lançamentos')
  const checked = backup.verified_at ? `Conferida em ${formatMoment(backup.verified_at)}, com ${content}.` : `Feita em ${formatMoment(backup.created_at)}, com ${content}, e nunca conferida.`
  if (state === 'old') {
    const why = expired ? `Sua última cópia tem ${plural(days, 'dia', 'dias')}` : `${plural(added, 'item novo', 'itens novos')} fora da cópia`
    return { state, title: why, text: `${checked} Faça outra para guardar o que mudou.` }
  }
  if (state === 'unverified') return { state, title: 'Falta conferir sua cópia', text: `Feita em ${formatMoment(backup.created_at)}, com ${content}. Confira para ter certeza de que ela abre.` }
  return { state, title: 'Cópia em dia', text: `Cópia conferida em ${formatMoment(backup.verified_at ?? '')}, ${content}.` }
}

export default function BackupSettings() {
  const id = useId()
  const { data, hasPin } = useVaultState()
  const toast = useUI((s) => s.toast)
  const update = useUpdateSettings()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const close = useCallback(() => setDialog(null), [])
  const status = useMemo(() => (data ? describe(data) : null), [data])
  if (!data || !status) return null
  const { icon: Icon, tone } = LOOK[status.state]
  const days = data.settings.backup_reminder_days

  const restore = async (next: VaultData, from: RestoreSource) => {
    // O PIN deste aparelho continua: só os dados mudam. O arquivo do site antigo não traz preferências.
    await change((draft) => replaceAll(draft, from === 'online' ? { ...next, settings: draft.settings } : next))
    toast('Dados trocados pelos do arquivo.')
    close()
  }

  return (
    <section id="copia" className="glass rounded-2xl p-4 sec-section" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} className="section-title">Cópia de segurança</h2>
      <div className="sec-status">
        <span className={`sec-status-icon ${tone}`} aria-hidden><Icon size={24} /></span>
        <div>
          <p className="sec-status-title">{status.title}</p>
          <p className="sec-status-text">{status.text}</p>
        </div>
      </div>

      <div className="sec-actions">
        {status.state === 'unverified' && (
          <button type="button" className="btn-primary sec-btn-icon" onClick={() => setDialog('verify')}><FileCheck2 size={18} aria-hidden />Conferir cópia</button>
        )}
        <button type="button" className={`${status.state === 'none' || status.state === 'old' ? 'btn-primary' : 'btn-ghost'} sec-btn-icon`} onClick={() => setDialog('create')}>
          <HardDriveDownload size={18} aria-hidden />{data.backup ? 'Criar nova cópia' : 'Criar cópia'}
        </button>
        {data.backup && status.state !== 'unverified' && (
          <button type="button" className="btn-ghost sec-btn-icon" onClick={() => setDialog('verify')}><FileCheck2 size={16} aria-hidden />Conferir cópia</button>
        )}
        <button type="button" className="btn-ghost sec-btn-icon" onClick={() => setDialog('restore')}><ArchiveRestore size={16} aria-hidden />Restaurar cópia</button>
      </div>

      <div>
        <label htmlFor={`${id}-prazo`} className="field-label">Lembrar de fazer uma cópia nova</label>
        <select
          id={`${id}-prazo`} className="fin-select" disabled={update.isPending} value={days}
          onChange={(e) => { update.mutateAsync({ backup_reminder_days: Number(e.target.value) }).catch((err) => toast(errorMessage(err), 'error')) }}
        >
          {[...new Set([...REMIND_EVERY, ...(days > 0 ? [days] : [])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>A cada {n} dias</option>)}
          <option value={0}>Não lembrar</option>
        </select>
      </div>

      {dialog && (
        <Modal open onClose={close} title={TITLES[dialog]}>
          {dialog === 'create' && <CreateBackup onVerify={() => setDialog('verify')} onClose={close} />}
          {dialog === 'verify' && <VerifyBackup onClose={close} />}
          {dialog === 'restore' && (
            <RestoreBackup
              current={data} askPin={hasPin} confirmLabel="Trocar meus dados" busyLabel="Trocando…" onData={restore}
              warning="O que está aqui hoje será apagado e trocado pelo que está no arquivo. Seu PIN continua o mesmo. Na dúvida, crie antes uma cópia dos dados de hoje."
            />
          )}
        </Modal>
      )}
    </section>
  )
}
