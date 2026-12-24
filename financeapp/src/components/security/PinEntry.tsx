import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleAlert, Delete } from 'lucide-react'
import { errorMessage } from '@/lib/errors'
import { getVault } from '@/lib/vault/client'
import { isVaultError } from '@/lib/vault/errors'
import { PIN_MAX, PIN_MIN } from '@/lib/vault/pin'
import { useBusy } from './busy'
import { formatWait, spokenWait } from './pin-problem'
import VaultRing from './VaultRing'

interface Props {
  submitLabel: string
  busyLabel?: string
  /** Um erro lançado aqui aparece na tela. O PIN digitado é sempre apagado. */
  onSubmit: (pin: string) => Promise<void>
  /** Confere um PIN que já existe: respeita a espera depois de tentativas erradas. */
  guarded?: boolean
  /** Mensagem vinda da etapa anterior. */
  notice?: string | null
  danger?: boolean
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9']

/**
 * Teclado próprio para o PIN: não passa pelo teclado do sistema (que pode
 * sugerir, guardar ou enviar o que é digitado). Também aceita teclado físico.
 */
export default function PinEntry({ submitLabel, busyLabel = 'Conferindo…', onSubmit, guarded = false, notice = null, danger = false }: Props) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(notice)
  const [shake, setShake] = useState(0)
  /** Espera em andamento: até quando vai e quanto era no começo. */
  const [wait, setWait] = useState<{ until: number; total: number } | null>(null)
  const [left, setLeft] = useState(0)
  const { busy, run } = useBusy()
  const root = useRef<HTMLDivElement>(null)
  const blocked = busy || wait !== null

  const waitFor = useCallback((ms: number) => {
    if (ms <= 0) return
    setLeft(ms)
    setWait({ until: Date.now() + ms, total: ms })
  }, [])

  // A espera continua valendo depois de fechar e abrir o app.
  useEffect(() => {
    if (!guarded) return
    let alive = true
    getVault().waitTime().then((ms) => { if (alive) waitFor(ms) }).catch(() => {})
    return () => { alive = false }
  }, [guarded, waitFor])

  useEffect(() => {
    if (!wait) return
    const timer = setInterval(() => {
      const rest = wait.until - Date.now()
      if (rest > 0) return setLeft(rest)
      setWait(null)
      setError(null)
    }, 250)
    return () => clearInterval(timer)
  }, [wait])

  const press = useCallback((digit: string) => {
    if (blocked) return
    setError(null)
    setPin((p) => (p.length < PIN_MAX ? p + digit : p))
  }, [blocked])
  const erase = useCallback(() => { if (!blocked) setPin((p) => p.slice(0, -1)) }, [blocked])

  const submit = useCallback(() => {
    if (blocked || pin.length < PIN_MIN) return
    void run(async () => {
      try {
        await onSubmit(pin)
      } catch (e) {
        setError(errorMessage(e))
        setShake((n) => n + 1)
        if (isVaultError(e, 'wrong_pin') || isVaultError(e, 'locked_out')) waitFor(e.retryAfterMs)
      } finally {
        setPin('')
      }
    })
  }, [blocked, onSubmit, pin, run, waitFor])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (e.ctrlKey || e.metaKey || e.altKey || target?.closest('input, textarea, select')) return
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') erase()
      else if (e.key === 'Enter' && (!target?.closest('button, a') || target.closest('.sec-keypad'))) {
        // Enter confirma, mesmo com o foco em um número do teclado da tela.
        e.preventDefault()
        submit()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [press, erase, submit])

  // Recebe o foco ao aparecer: o teclado físico funciona sem precisar clicar.
  useEffect(() => {
    // Depois da janela, que ao abrir foca o primeiro botão.
    const frame = requestAnimationFrame(() => root.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [])

  const dots = Math.max(PIN_MIN, pin.length)
  // Sem tirar o foco de onde ele está ao tocar no teclado da tela.
  const keepFocus = (e: React.MouseEvent) => e.preventDefault()

  return (
    <div ref={root} className="sec-pin" role="group" aria-label="Digite o PIN" tabIndex={-1}>
      <div key={shake} className={`sec-dots${shake > 0 ? ' sec-shake' : ''}`} aria-hidden>
        {Array.from({ length: dots }, (_, i) => <span key={i} className={i < pin.length ? 'sec-dot sec-dot-on' : 'sec-dot'} />)}
      </div>
      <p className="sr-only" role="status">
        {pin.length === 0 ? '' : `${pin.length} ${pin.length === 1 ? 'número digitado' : 'números digitados'}`}
      </p>

      <div className="sec-pin-message">
        {wait ? (
          <p role="alert">
            <CircleAlert size={16} aria-hidden />
            <span className="sr-only">Muitas tentativas erradas. Espere {spokenWait(wait.total)} para tentar de novo.</span>
            <span aria-hidden>Muitas tentativas erradas. Tente de novo em <strong className="num">{formatWait(left)}</strong>.</span>
          </p>
        ) : error ? <p role="alert"><CircleAlert size={16} aria-hidden />{error}</p> : null}
      </div>

      <div className="sec-keypad">
        {KEYS.map((k) => (
          <button key={k} type="button" className="sec-key" onMouseDown={keepFocus} onClick={() => press(k)} disabled={blocked}>{k}</button>
        ))}
        <span aria-hidden />
        <button type="button" className="sec-key" onMouseDown={keepFocus} onClick={() => press('0')} disabled={blocked}>0</button>
        <button type="button" className="sec-key sec-key-plain" onMouseDown={keepFocus} onClick={erase} disabled={blocked || pin === ''} aria-label="Apagar último número">
          <Delete size={24} aria-hidden />
        </button>
      </div>

      <button type="button" className={`${danger ? 'btn-danger' : 'btn-primary'} sec-wide`} onClick={submit} disabled={blocked || pin.length < PIN_MIN}>
        {busy ? <span className="sec-busy"><VaultRing size={20} spinning />{busyLabel}</span> : submitLabel}
      </button>
    </div>
  )
}
