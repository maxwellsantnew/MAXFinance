import { useEffect, useId, useState } from 'react'
import { Check, Copy, Share, Download } from 'lucide-react'
import Field from '@/components/ui/Field'
import { errorMessage } from '@/lib/errors'
import { getVault, withoutAutoLock } from '@/lib/vault/client'
import { copyText, saveText, usesShareSheet } from '@/lib/vault/files'
import Notice from './Notice'

/** Tempo para guardar o código em outro app sem o MAXFinance bloquear no meio. */
const HOLD_MS = 10 * 60_000

/** Aceita letras parecidas, como o cofre aceita (O por 0, I e L por 1). */
const plain = (text: string) => text.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0')

interface Props {
  code: string
  onDone: () => void
  /** A pessoa tentou fechar antes de guardar. */
  warnUnsaved?: boolean
}

/** Mostra o código de recuperação uma única vez e só continua depois de conferir que foi guardado. */
export default function RecoveryCode({ code, onDone, warnUnsaved = false }: Props) {
  const id = useId()
  const [saved, setSaved] = useState(false)
  const [ending, setEnding] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [mobile, setMobile] = useState(false)
  const groups = code.split('-')

  useEffect(() => { setMobile(usesShareSheet()) }, [])

  useEffect(() => {
    let release = () => {}
    void withoutAutoLock(() => new Promise<void>((resolve) => { release = resolve }), HOLD_MS)
    return () => release()
  }, [])

  const copy = async () => {
    setMessage(await copyText(code) ? 'Código copiado. Cole em um lugar seguro.' : 'Não deu para copiar. Anote o código.')
  }
  const share = async () => {
    try {
      const result = await saveText('maxfinance-codigo-de-recuperacao.txt', `Código de recuperação do MAXFinance: ${code}`)
      if (result === 'downloaded') setMessage('Arquivo salvo nos seus Downloads. Mova para um lugar seguro.')
      if (result === 'shared') setMessage('Confira se ele ficou guardado onde você escolheu.')
    } catch (e) {
      setMessage(errorMessage(e))
    }
  }
  const confirm = () => {
    if (plain(ending) === plain(code).slice(-4)) {
      // Se não gravar, o aviso de código não guardado continua: pior seria sumir sem estar guardado.
      void getVault().confirmRecoveryCode().catch(() => {}).finally(onDone)
      return
    }
    setError('Não confere. Olhe os 4 últimos caracteres do código que você guardou.')
  }

  return (
    <div className="sec-stack">
      <p className="sec-lead">
        Se você esquecer o PIN, só este código abre seus dados. Ninguém consegue abrir sem ele, nem quem fez o app.
      </p>

      <div className="sec-code" role="img" aria-label={saved ? 'Código escondido' : `Código: ${groups.map((g) => [...g].join(' ')).join(', ')}`}>
        {groups.map((g, i) => <span key={i} aria-hidden>{saved ? '••••' : g}</span>)}
      </div>

      {!saved && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-ghost sec-btn-icon" onClick={copy}><Copy size={16} aria-hidden />Copiar</button>
            <button type="button" className="btn-ghost sec-btn-icon" onClick={share}>
              {mobile ? <><Share size={16} aria-hidden />Guardar</> : <><Download size={16} aria-hidden />Baixar</>}
            </button>
          </div>
          <p role="status" className="field-hint sec-center" hidden={!message}>{message}</p>
          <Notice kind="warning">
            Ele só aparece agora. Guarde no app de senhas ou anote em um papel que fique longe do aparelho.
          </Notice>
        </>
      )}
      {warnUnsaved && <Notice kind="error">Guarde o código antes de sair. Depois não dá para ver de novo.</Notice>}

      <label className="sec-check">
        <input type="checkbox" checked={saved} onChange={(e) => { setSaved(e.target.checked); setEnding(''); setError(null) }} />
        <span>Guardei meu código</span>
      </label>

      {saved && (
        <form className="sec-stack" noValidate onSubmit={(e) => { e.preventDefault(); confirm() }}>
          <Field label="Digite os 4 últimos caracteres do código guardado" htmlFor={id} error={error ?? undefined} hint="Para ver o código de novo, desmarque a caixa acima.">
            <input
              id={id} className="fin-input sec-code-input" value={ending} maxLength={8} autoFocus autoComplete="off" autoCapitalize="characters"
              autoCorrect="off" spellCheck={false} onChange={(e) => { setEnding(e.target.value.toUpperCase()); setError(null) }}
              aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
            />
          </Field>
          <button type="submit" className="btn-primary sec-btn-icon sec-wide" disabled={plain(ending).length < 4}>
            <Check size={18} aria-hidden />Continuar
          </button>
        </form>
      )}
    </div>
  )
}
