import { useCallback, useEffect, useRef, useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { LogoMark } from '@/components/brand/Logo'
import EraseAll from '@/components/security/EraseAll'
import { biometricName } from '@/components/security/biometric-name'
import { useBusy } from '@/components/security/busy'
import { wasLockedByHand } from '@/components/security/lock-now'
import Notice from '@/components/security/Notice'
import PinEntry from '@/components/security/PinEntry'
import { errorMessage } from '@/lib/errors'
import { isNativeApp } from '@/lib/native'
import { getVault, useVaultState } from '@/lib/vault/client'
import { isVaultError } from '@/lib/vault/errors'
import DamagedScreen from './DamagedScreen'
import GateStep from './GateStep'
import RecoverSteps from './RecoverSteps'
import RestoreSteps from './RestoreSteps'

type Mode = 'open' | 'recover' | 'lost' | 'restore' | 'erase' | 'damaged'

function LostEverything({ onBack, onRestore, onErase }: { onBack: () => void; onRestore: () => void; onErase: () => void }) {
  return (
    <GateStep title="Sem o PIN e sem o código" onBack={onBack}
      lead="Sem um dos dois, ninguém consegue abrir estes dados. Nem quem fez o app. É isso que protege você se o aparelho for roubado."
      actions={
        <>
          <button type="button" className="btn-primary sec-wide" onClick={onRestore}>Restaurar uma cópia de segurança</button>
          <button type="button" className="btn-ghost sec-wide sec-danger-outline" onClick={onErase}>Apagar tudo e recomeçar</button>
        </>
      }>
      <Notice>Antes de desistir, procure o código no app de senhas, nas notas, nas fotos e nos papéis. Ele tem 24 letras e números.</Notice>
      <p className="sec-lead">Se você tem uma cópia de segurança e sabe a senha dela, dá para trazer tudo de volta agora.</p>
    </GateStep>
  )
}

export default function LockScreen() {
  const { hasBiometric } = useVaultState()
  const [mode, setMode] = useState<Mode>('open')
  const [usePin, setUsePin] = useState(!hasBiometric)
  const [label, setLabel] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { busy, run } = useBusy()
  const lockedByHand = useRef<boolean | null>(null)
  lockedByHand.current ??= wasLockedByHand()

  /** Os dados não abrem: relê do disco, porque outra janela pode ter apagado tudo. */
  const handleDamage = useCallback(async () => {
    if ((await getVault().start()) === 'locked') setMode('damaged')
  }, [])

  const withBiometric = useCallback(() => run(async () => {
    setNotice(null)
    try {
      await getVault().unlockWithBiometric()
    } catch (e) {
      if (isVaultError(e, 'damaged')) return handleDamage()
      if (isVaultError(e, 'biometric_cancelled')) return
      setNotice(errorMessage(e))
      setUsePin(true)
    }
  }), [run, handleDamage])

  useEffect(() => {
    if (!hasBiometric) return
    let alive = true
    getVault().biometricLabel().then((name) => {
      if (!alive) return
      setLabel(name)
      if (!name) setUsePin(true)
    }).catch(() => {})
    return () => { alive = false }
  }, [hasBiometric])

  // No app, a biometria aparece sozinha. No navegador, o iPhone só aceita depois de um toque.
  useEffect(() => {
    if (!hasBiometric || !isNativeApp() || lockedByHand.current) return
    let asked = false
    const ask = () => {
      if (asked || document.visibilityState !== 'visible') return
      asked = true
      void withBiometric()
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => document.removeEventListener('visibilitychange', ask)
  }, [hasBiometric, withBiometric])

  // Quem começa a digitar números no teclado físico quer usar o PIN.
  useEffect(() => {
    if (usePin || mode !== 'open') return
    const onKey = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) setUsePin(true) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [usePin, mode])

  const back = () => { setNotice(null); setMode('open') }

  if (mode === 'damaged') return <DamagedScreen onRetry={back} />
  if (mode === 'recover') {
    return <RecoverSteps onBack={back} onDone={back} onLost={() => setMode('lost')} onDamaged={() => setMode('damaged')} />
  }
  if (mode === 'lost') return <LostEverything onBack={() => setMode('recover')} onRestore={() => setMode('restore')} onErase={() => setMode('erase')} />
  if (mode === 'restore') {
    return (
      <RestoreSteps onBack={() => setMode('lost')} onDone={back} save={(data) => getVault().replaceDamaged(data)}
        warning="Os dados trancados neste aparelho serão apagados e trocados pelos da cópia. O PIN antigo deixa de valer." />
    )
  }
  if (mode === 'erase') {
    return (
      <GateStep title="Apagar tudo e recomeçar" onBack={() => setMode('lost')}>
        <EraseAll askPin={false} onCancel={() => setMode('lost')} />
      </GateStep>
    )
  }

  return (
    <main className="gate gate-lock">
      <LogoMark size={64} />
      <div>
        <h1 className="gate-lock-title">Seu cofre está trancado</h1>
        <p className="sec-status-text">{usePin ? 'Digite seu PIN para abrir.' : 'Só você consegue abrir.'}</p>
      </div>
      {usePin ? (
        <PinEntry key={notice ?? 'pin'} guarded notice={notice} submitLabel="Desbloquear" busyLabel="Abrindo…" onSubmit={async (pin) => {
          try {
            await getVault().unlockWithPin(pin)
          } catch (e) {
            if (!isVaultError(e, 'damaged')) throw e
            await handleDamage()
          }
        }} />
      ) : (
        <div className="sec-stack sec-wide gate-lock-biometric">
          <button type="button" className="btn-primary sec-btn-icon sec-wide gate-big" onClick={() => void withBiometric()} disabled={busy}>
            <Fingerprint size={22} aria-hidden />{busy ? 'Abrindo…' : `Desbloquear com ${biometricName(label)}`}
          </button>
          <button type="button" className="btn-ghost sec-wide" onClick={() => setUsePin(true)} disabled={busy}>Usar o PIN</button>
        </div>
      )}
      <div className="gate-lock-links">
        {usePin && hasBiometric && label && (
          <button type="button" className="gate-link" onClick={() => { setNotice(null); setUsePin(false) }}>Usar {biometricName(label)}</button>
        )}
        <button type="button" className="gate-link" onClick={() => setMode('recover')}>Esqueci o PIN</button>
      </div>
    </main>
  )
}
