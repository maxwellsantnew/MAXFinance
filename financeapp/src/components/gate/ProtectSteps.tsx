import { useEffect, useRef, useState } from 'react'
import { Fingerprint, LockKeyhole, ShieldCheck } from 'lucide-react'
import { biometricName } from '@/components/security/biometric-name'
import { useBusy } from '@/components/security/busy'
import Notice from '@/components/security/Notice'
import PinSetup from '@/components/security/PinSetup'
import RecoveryCode from '@/components/security/RecoveryCode'
import { errorMessage } from '@/lib/errors'
import { getVault, notifyOtherWindows, requestPersistence, withoutAutoLock } from '@/lib/vault/client'
import GateStep from './GateStep'
import { useGateHold } from './use-gate-hold'

/** Depois de um PIN novo: guardar o código e, se o aparelho tiver, ligar a biometria. */
export function NewPinSteps({ code, pin, onDone }: { code: string; pin: string; onDone: () => void }) {
  const [biometric, setBiometric] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useBusy()
  useEffect(() => {
    getVault().biometricLabel().then(setBiometric).catch(() => {})
  }, [])

  if (saved && biometric) {
    const enable = () => run(async () => {
      setError(null)
      try {
        await withoutAutoLock(() => getVault().enableBiometric(pin))
        onDone()
      } catch (e) {
        setError(errorMessage(e))
      }
    })
    return (
      <GateStep key="biometria" title={`Abrir com ${biometricName(biometric)}?`} lead="Fica mais rápido no dia a dia. O PIN continua valendo."
        actions={
          <>
            <button type="button" className="btn-primary sec-btn-icon sec-wide" onClick={() => void enable()} disabled={busy}>
              <Fingerprint size={18} aria-hidden />{busy ? 'Ativando…' : 'Ativar'}
            </button>
            <button type="button" className="btn-ghost sec-wide" onClick={onDone} disabled={busy}>Agora não</button>
          </>
        }>
        {error && <Notice kind="error">{error}</Notice>}
      </GateStep>
    )
  }
  return (
    <GateStep key="codigo" title="Guarde seu código de recuperação">
      <RecoveryCode code={code} onDone={() => (biometric ? setSaved(true) : onDone())} />
    </GateStep>
  )
}

interface Props {
  step?: { now: number; total: number }
  onBack: () => void
  /** Grava os dados no cofre. Só é chamado uma vez, no fim. */
  save: () => Promise<void>
  onDone?: () => void
}

/** Última etapa: escolher a proteção e só então gravar tudo de uma vez. */
export default function ProtectSteps({ step, onBack, save, onDone }: Props) {
  const [stage, setStage] = useState<'choose' | 'pin'>('choose')
  const [created, setCreated] = useState<{ code: string; pin: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const saved = useRef(false)
  const { hold, release } = useGateHold()
  const { busy, run } = useBusy()

  const store = async () => {
    if (saved.current) return
    // O cofre abre assim que grava; a tela fica até o código ser guardado.
    hold()
    try {
      await save()
    } catch (e) {
      release()
      throw e
    }
    saved.current = true
    notifyOtherWindows()
    void requestPersistence()
  }
  const finish = () => { onDone?.(); release() }
  const later = () => run(async () => {
    setError(null)
    try {
      await store()
      finish()
    } catch (e) {
      setError(errorMessage(e))
    }
  })

  if (created) return <NewPinSteps {...created} onDone={finish} />
  if (stage === 'pin') {
    return (
      <GateStep key="pin" title="Crie seu PIN" step={step} onBack={() => setStage('choose')}>
        <PinSetup busyLabel="Guardando…" onSubmit={async (pin) => {
          await store()
          setCreated({ pin, code: await getVault().setPin(pin) })
        }} />
      </GateStep>
    )
  }
  return (
    <GateStep key="escolha" title="Proteja com um PIN" step={step} onBack={busy || saved.current ? undefined : onBack}
      lead="O PIN tranca o arquivo com seus dados. Mesmo com o aparelho desbloqueado, ninguém abre sem ele."
      actions={
        <>
          <button type="button" className="btn-primary sec-btn-icon sec-wide" onClick={() => setStage('pin')} disabled={busy}><LockKeyhole size={18} aria-hidden />Criar PIN (recomendado)</button>
          <button type="button" className="btn-ghost sec-wide" onClick={() => void later()} disabled={busy}>{busy ? 'Guardando…' : 'Deixar para depois'}</button>
        </>
      }>
      <ul className="gate-points">
        <li><ShieldCheck size={20} aria-hidden /><span><strong>Tranca sozinho</strong>Quando você sai do app, ele fecha o cofre de novo.</span></li>
        <li><LockKeyhole size={20} aria-hidden /><span><strong>Só você sabe</strong>O PIN não fica guardado em lugar nenhum. Você recebe um código para o caso de esquecer.</span></li>
      </ul>
      <p className="field-hint">Se preferir, crie depois em Configurações. Até lá, quem abrir seu aparelho consegue abrir o app.</p>
      {error && <Notice kind="error">{error}</Notice>}
    </GateStep>
  )
}
