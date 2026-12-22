import { useState } from 'react'
import EraseAll from '@/components/security/EraseAll'
import { useBusy } from '@/components/security/busy'
import Notice from '@/components/security/Notice'
import { errorMessage } from '@/lib/errors'
import { getVault, useVaultState } from '@/lib/vault/client'
import GateStep from './GateStep'
import RecoverSteps from './RecoverSteps'
import RestoreSteps from './RestoreSteps'

/** Os dados existem, mas não abrem. Nada é apagado sem a pessoa pedir e confirmar. */
export default function DamagedScreen({ onRetry }: { onRetry?: () => void }) {
  const { hasPin } = useVaultState()
  const [mode, setMode] = useState<'main' | 'recover' | 'restore' | 'erase'>('main')
  const [message, setMessage] = useState<string | null>(null)
  const { busy, run } = useBusy()

  const retry = () => run(async () => {
    setMessage(null)
    try {
      const status = await getVault().start()
      if (status === 'damaged') setMessage('Tentamos de novo e ainda não abriu. Feche o app por completo, abra outra vez e tente mais uma vez. Se continuar, restaure uma cópia.')
      else onRetry?.()
    } catch (e) {
      setMessage(errorMessage(e))
    }
  })
  const main = () => setMode('main')

  if (mode === 'recover') {
    return (
      <RecoverSteps onBack={main} onLost={main} onDone={() => { main(); onRetry?.() }} onDamaged={() => {
        setMessage('O código está certo, mas os dados gravados estão com defeito. Uma cópia de segurança é o caminho agora.')
        main()
      }} />
    )
  }
  if (mode === 'restore') {
    return (
      <RestoreSteps onBack={main} onDone={() => { main(); onRetry?.() }} save={(data) => getVault().replaceDamaged(data)}
        warning="Os dados com defeito deste aparelho serão apagados e trocados pelos da cópia." />
    )
  }
  if (mode === 'erase') {
    return <GateStep title="Apagar tudo e recomeçar" onBack={main}><EraseAll askPin={false} onCancel={main} /></GateStep>
  }
  return (
    <GateStep title="Seus dados não abriram"
      lead="Eles continuam guardados neste aparelho, mas o app não conseguiu ler. Pode ser uma falha passageira. Nada foi apagado."
      actions={
        <>
          <button type="button" className="btn-primary sec-wide" onClick={() => void retry()} disabled={busy}>{busy ? 'Tentando…' : 'Tentar de novo'}</button>
          {hasPin && <button type="button" className="btn-ghost sec-wide" onClick={() => setMode('recover')} disabled={busy}>Usar código de recuperação</button>}
          <button type="button" className="btn-ghost sec-wide" onClick={() => setMode('restore')} disabled={busy}>Restaurar uma cópia de segurança</button>
          <button type="button" className="gate-link gate-link-danger" onClick={() => setMode('erase')} disabled={busy}>Apagar tudo e recomeçar</button>
        </>
      }>
      {message && <Notice kind="error">{message}</Notice>}
      <Notice>Se você tem uma cópia de segurança, dá para trazer de volta tudo o que estava nela.</Notice>
    </GateStep>
  )
}
