import { useId, useState } from 'react'
import Field from '@/components/ui/Field'
import { clearAppearance } from '@/lib/appearance'
import { errorMessage } from '@/lib/errors'
import { clearReminders } from '@/lib/reminders'
import { getVault, notifyOtherWindows } from '@/lib/vault/client'
import { useBusy } from './busy'
import Notice from './Notice'
import PinEntry from './PinEntry'
import Stage from './Stage'

const WORD = 'APAGAR'

interface Props {
  /** Com o cofre aberto e com PIN, só apaga depois de conferir o PIN. */
  askPin: boolean
  onCancel: () => void
}

/** Apagar tudo: exige digitar a palavra e, quando existe, o PIN. */
export default function EraseAll({ askPin, onCancel }: Props) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const [pinStep, setPinStep] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useBusy()
  const ready = typed.trim().toUpperCase() === WORD

  const erase = async () => {
    await getVault().destroy()
    clearAppearance()
    notifyOtherWindows()
    // Os avisos agendados ficam no sistema, fora do cofre.
    await clearReminders().catch(() => {})
    // Recarrega: nada do que estava na memória do app continua por aqui.
    window.location.replace('/')
  }
  const next = () => {
    if (!ready) return
    if (askPin) return setPinStep(true)
    void run(async () => {
      try {
        await erase()
      } catch (e) {
        setError(errorMessage(e))
      }
    })
  }

  if (pinStep) {
    return (
      <Stage key="pin" label="Confirme com o PIN">
        <p className="sec-lead">Digite seu PIN. Assim que ele for aceito, tudo é apagado.</p>
        <PinEntry guarded danger submitLabel="Apagar tudo agora" busyLabel="Apagando…" onSubmit={async (pin) => {
          await getVault().confirmPin(pin)
          await erase()
        }} />
        <button type="button" className="btn-ghost sec-wide" onClick={onCancel}>Cancelar</button>
      </Stage>
    )
  }
  return (
    <Stage key="palavra" label="Apagar tudo" onSubmit={next}>
      <Notice kind="warning">
        Contas, lançamentos, metas e configurações somem deste aparelho para sempre. Só volta o que estiver em uma cópia de segurança.
      </Notice>
      <Field label={`Para confirmar, digite ${WORD}`} htmlFor={id}>
        <input
          id={id} className="fin-input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off"
          autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={12}
        />
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancelar</button>
        <button type="submit" className="btn-danger" disabled={!ready || busy}>{busy ? 'Apagando…' : askPin ? 'Continuar' : 'Apagar tudo'}</button>
      </div>
    </Stage>
  )
}
