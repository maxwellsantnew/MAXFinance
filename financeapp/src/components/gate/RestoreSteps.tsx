import { useState } from 'react'
import RestoreBackup, { type RestoreSource } from '@/components/security/RestoreBackup'
import type { VaultData } from '@/lib/engine/schema'
import GateStep from './GateStep'
import ProtectSteps from './ProtectSteps'

interface Props {
  source?: RestoreSource
  warning?: string
  onBack: () => void
  save: (data: VaultData) => Promise<void>
  onDone?: () => void
}

/** Trazer dados de um arquivo e, em seguida, proteger com PIN. Só grava no fim. */
export default function RestoreSteps({ source = 'backup', warning, onBack, save, onDone }: Props) {
  const [data, setData] = useState<VaultData | null>(null)
  if (data) return <ProtectSteps onBack={() => setData(null)} save={() => save(data)} onDone={onDone} />
  return (
    <GateStep title={source === 'backup' ? 'Restaurar cópia de segurança' : 'Trazer dados da versão com login'} onBack={onBack}>
      <RestoreBackup source={source} warning={warning} confirmLabel="Usar estes dados" onData={setData} />
    </GateStep>
  )
}
