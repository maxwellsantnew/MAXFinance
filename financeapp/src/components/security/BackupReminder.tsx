import Link from 'next/link'
import { useMemo, useState } from 'react'
import { ShieldAlert, X } from 'lucide-react'
import { useVaultState } from '@/lib/vault/client'
import { backupInfo, backupReminder, formatMoment, plural } from './backup-status'

/** Vale até fechar o app: na próxima abertura o lembrete volta, se ainda precisar. */
let dismissed = false

/** Lembrete da tela inicial. Não ocupa espaço quando a cópia está em dia. */
export default function BackupReminder() {
  const { data } = useVaultState()
  const [hidden, setHidden] = useState(dismissed)
  const kind = useMemo(() => (data ? backupReminder(data) : null), [data])
  if (hidden || !kind || !data) return null

  const texts = {
    none: { title: 'Seus dados estão só neste aparelho', text: 'Faça uma cópia de segurança. Leva cerca de um minuto.', action: 'Criar cópia' },
    unverified: { title: 'Falta conferir sua cópia', text: `Ela foi feita em ${formatMoment(data.backup?.created_at ?? '')}. Veja se o arquivo abre.`, action: 'Conferir cópia' },
    old: { title: `Sua última cópia tem ${plural(backupInfo(data).days, 'dia', 'dias')}`, text: 'Faça outra para não perder o que mudou desde então.', action: 'Atualizar cópia' },
  }[kind]
  return (
    <aside className="glass rounded-2xl sec-reminder" aria-label="Lembrete de cópia de segurança">
      <span className="sec-status-icon sec-tone-warning" aria-hidden><ShieldAlert size={20} /></span>
      <div className="sec-reminder-text">
        <p className="sec-status-title">{texts.title}</p>
        <p className="sec-status-text">{texts.text}</p>
        <Link href="/configuracoes#copia" className="sec-reminder-link">{texts.action}</Link>
      </div>
      <button type="button" className="icon-btn icon-btn-sm" aria-label="Dispensar lembrete por agora" onClick={() => { dismissed = true; setHidden(true) }}>
        <X size={16} aria-hidden />
      </button>
    </aside>
  )
}
