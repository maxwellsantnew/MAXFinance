import { useEffect, useId, useRef, useState } from 'react'
import PinSetup from '@/components/security/PinSetup'
import Field from '@/components/ui/Field'
import { errorMessage } from '@/lib/errors'
import { useBusy } from '@/components/security/busy'
import { getVault, notifyOtherWindows } from '@/lib/vault/client'
import { normalizeRecoveryCode } from '@/lib/vault/crypto'
import { isVaultError } from '@/lib/vault/errors'
import GateStep from './GateStep'
import { NewPinSteps } from './ProtectSteps'
import { useGateHold } from './use-gate-hold'

interface Props {
  onBack: () => void
  onDone: () => void
  /** Perdeu também o código. */
  onLost: () => void
  /** O código está certo, mas os dados não abrem. */
  onDamaged: () => void
}

/** Texto colado inteiro ("Código de recuperação do MAXFinance: ABCD-…"): fica só o código. */
const FULL_CODE = /(?:[0-9A-Z]{4}-){5}[0-9A-Z]{4}/
const pretty = (text: string) => (FULL_CODE.exec(text.toUpperCase())?.[0] ?? text).toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 24).replace(/(.{4})(?=.)/g, '$1-')

/** Esqueceu o PIN: código de recuperação, PIN novo e código novo. */
export default function RecoverSteps({ onBack, onDone, onLost, onDamaged }: Props) {
  const id = useId()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [stage, setStage] = useState<'code' | 'pin'>('code')
  const [created, setCreated] = useState<{ code: string; pin: string } | null>(null)
  // Se o código estiver errado, o PIN já escolhido não precisa ser digitado outra vez.
  const chosen = useRef('')
  const { hold, release } = useGateHold()
  const { busy, run } = useBusy()
  useEffect(() => () => { chosen.current = '' }, [])

  const reset = async (pin: string) => {
    hold()
    try {
      const next = await getVault().resetWithRecovery(code, pin)
      notifyOtherWindows()
      chosen.current = ''
      setCode('')
      setCreated({ code: next, pin })
    } catch (e) {
      release()
      if (isVaultError(e, 'damaged')) return onDamaged()
      if (!isVaultError(e, 'wrong_code')) throw e
      chosen.current = pin
      setError('Este código não abre os dados deste aparelho. Confira cada letra e número. Se você trocou o PIN depois, vale só o código mais novo.')
      setStage('code')
    }
  }
  const next = () => {
    if (!normalizeRecoveryCode(code)) return setError('O código tem 24 letras e números. Confira se falta algum.')
    setError(null)
    if (!chosen.current) return setStage('pin')
    void run(async () => {
      try {
        await reset(chosen.current)
      } catch (e) {
        setError(errorMessage(e))
      }
    })
  }

  if (created) return <NewPinSteps {...created} onDone={() => { onDone(); release() }} />
  if (stage === 'pin') {
    return (
      <GateStep key="pin" title="Crie um PIN novo" onBack={() => setStage('code')}>
        <PinSetup submitLabel="Trocar PIN e abrir" busyLabel="Abrindo…" onSubmit={reset} />
      </GateStep>
    )
  }
  return (
    <GateStep key="codigo" title="Esqueceu o PIN?" onBack={onBack} onSubmit={next}
      lead="Digite o código de recuperação que você guardou quando criou o PIN. Depois você escolhe um PIN novo."
      actions={
        <>
          <button type="submit" className="btn-primary sec-wide" disabled={busy || code === ''}>{busy ? 'Abrindo…' : 'Continuar'}</button>
          <button type="button" className="gate-link" onClick={onLost} disabled={busy}>Também perdi o código</button>
        </>
      }>
      <Field label="Código de recuperação" htmlFor={id} error={error ?? undefined} hint="São 24 letras e números. Os tracinhos entram sozinhos.">
        <textarea
          id={id} className="fin-input sec-code-input" rows={2} value={code} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
          onChange={(e) => { setCode(pretty(e.target.value)); setError(null) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next() } }}
          aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
        />
      </Field>
    </GateStep>
  )
}
