import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Fingerprint, KeyRound, LifeBuoy, LockKeyhole, ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { errorMessage } from '@/lib/errors'
import { useSettings, useUpdateSettings } from '@/lib/queries'
import { useUI } from '@/lib/store'
import { getVault, notifyOtherWindows, requestPersistence, useVaultState, withoutAutoLock } from '@/lib/vault/client'
import { biometricName } from './biometric-name'
import { lockNow } from './lock-now'
import Notice from './Notice'
import PinEntry from './PinEntry'
import PinSetup from './PinSetup'
import RecoveryCode from './RecoveryCode'
import Stage from './Stage'

type Action = 'create' | 'change' | 'code' | 'remove' | 'biometric'

const TITLES: Record<Action, string> = {
  create: 'Criar PIN', change: 'Trocar PIN', code: 'Novo código de recuperação', remove: 'Tirar o PIN', biometric: 'Ativar biometria',
}

const LOCK_OPTIONS = [
  { seconds: 0, label: 'Na hora' }, { seconds: 30, label: '30 segundos' }, { seconds: 60, label: '1 minuto' },
  { seconds: 300, label: '5 minutos' }, { seconds: 900, label: '15 minutos' },
]

function PinDialog({ action, biometric, onClose }: { action: Action; biometric: string; onClose: () => void }) {
  const { hasBiometric } = useVaultState()
  const toast = useUI((s) => s.toast)
  const current = useRef<string | undefined>(undefined)
  const [checked, setChecked] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const [hurry, setHurry] = useState(false)
  const lostBiometric = useRef(false)
  useEffect(() => () => { current.current = undefined }, [])

  const definePin = async (pin: string, oldPin?: string) => {
    lostBiometric.current = hasBiometric
    setCode(await getVault().setPin(pin, oldPin))
    current.current = undefined
    notifyOtherWindows()
  }
  const finish = () => {
    toast(action === 'create' ? 'PIN criado. O app agora abre só com ele.' : action === 'change' ? 'PIN trocado.' : 'Código novo criado. O antigo não vale mais.')
    if (lostBiometric.current) toast('A biometria foi desligada por segurança. Ative de novo se quiser.', 'info')
    onClose()
  }
  // Fechar com o código na tela faria a pessoa perder o código.
  const close = useCallback(() => (code ? setHurry(true) : onClose()), [code, onClose])

  let body: ReactNode
  if (code) {
    body = <Stage key="codigo" label="Código de recuperação"><RecoveryCode code={code} onDone={finish} warnUnsaved={hurry} /></Stage>
  } else if (action === 'create' || (action === 'change' && checked)) {
    body = <Stage key="novo" label="Novo PIN"><PinSetup submitLabel={action === 'create' ? 'Criar PIN' : 'Trocar PIN'} busyLabel="Guardando…" onSubmit={(pin) => definePin(pin, current.current)} /></Stage>
  } else if (action === 'change') {
    body = (
      <Stage key="atual" label="PIN atual">
        <p className="sec-lead">Digite o PIN que você usa hoje.</p>
        <PinEntry guarded submitLabel="Continuar" onSubmit={async (pin) => {
          await getVault().confirmPin(pin)
          current.current = pin
          setChecked(true)
        }} />
      </Stage>
    )
  } else if (action === 'code') {
    body = (
      <Stage key="gerar" label="Confirmar PIN">
        <p className="sec-lead">Use se você perdeu o código ou se alguém viu. O PIN continua o mesmo e o código antigo deixa de valer.</p>
        <PinEntry guarded submitLabel="Criar código novo" busyLabel="Criando…" onSubmit={(pin) => definePin(pin, pin)} />
      </Stage>
    )
  } else if (action === 'remove') {
    body = (
      <Stage key="tirar" label="Tirar o PIN">
        <Notice kind="warning">Sem PIN, quem estiver com seu aparelho desbloqueado consegue abrir o app e ver tudo.</Notice>
        <PinEntry guarded danger submitLabel="Tirar o PIN" busyLabel="Tirando…" onSubmit={async (pin) => {
          await getVault().removePin(pin)
          notifyOtherWindows()
          toast('PIN removido.', 'info')
          onClose()
        }} />
      </Stage>
    )
  } else {
    body = (
      <Stage key="biometria" label="Ativar biometria">
        <p className="sec-lead">Digite seu PIN. Depois o aparelho pede sua confirmação. O PIN continua valendo.</p>
        <PinEntry guarded submitLabel="Ativar" busyLabel="Ativando…" onSubmit={async (pin) => {
          await withoutAutoLock(() => getVault().enableBiometric(pin))
          notifyOtherWindows()
          toast(`Pronto. Você já pode abrir com ${biometric}.`)
          onClose()
        }} />
      </Stage>
    )
  }
  return <Modal open onClose={close} title={code ? 'Guarde seu código' : TITLES[action]}>{body}</Modal>
}

function Row({ icon, title, hint, onClick }: { icon: ReactNode; title: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" className="sec-row" onClick={onClick}>
      <span className="sec-row-icon" aria-hidden>{icon}</span>
      <span className="sec-row-text"><strong>{title}</strong><span>{hint}</span></span>
      <ChevronRight size={18} aria-hidden />
    </button>
  )
}

export default function SecuritySettings() {
  const id = useId()
  const { hasPin, hasBiometric, unsavedCode } = useVaultState()
  const settings = useSettings().data
  const update = useUpdateSettings()
  const toast = useUI((s) => s.toast)
  const [action, setAction] = useState<Action | null>(null)
  const [biometric, setBiometric] = useState<string | null>(null)
  const [protectedStorage, setProtectedStorage] = useState(true)
  const close = useCallback(() => setAction(null), [])

  useEffect(() => {
    let alive = true
    getVault().biometricLabel().then((label) => { if (alive) setBiometric(label) }).catch(() => {})
    void requestPersistence().then((ok) => { if (alive) setProtectedStorage(ok) })
    return () => { alive = false }
  }, [])

  const report = (e: unknown) => toast(errorMessage(e), 'error')
  const toggleBiometric = () => {
    if (!hasBiometric) return setAction('biometric')
    getVault().disableBiometric().then(() => { notifyOtherWindows(); toast('Biometria desligada. Use o PIN para abrir.', 'info') }).catch(report)
  }

  return (
    <section id="seguranca" className="glass rounded-2xl p-4 sec-section" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} className="section-title">Segurança</h2>

      <div className="sec-status">
        <span className={`sec-status-icon ${hasPin ? 'sec-tone-ok' : 'sec-tone-warning'}`} aria-hidden>
          {hasPin ? <ShieldCheck size={24} /> : <ShieldAlert size={24} />}
        </span>
        <div>
          <p className="sec-status-title">{hasPin ? 'Protegido com PIN' : 'Sem PIN'}</p>
          <p className="sec-status-text">
            {hasPin ? 'Sem o PIN, os dados deste aparelho não abrem.' : 'Quem pegar seu aparelho desbloqueado consegue ver suas contas.'}
          </p>
        </div>
      </div>

      {!hasPin && <button type="button" className="btn-primary sec-btn-icon sec-wide" onClick={() => setAction('create')}><LockKeyhole size={18} aria-hidden />Criar PIN</button>}

      {unsavedCode && !action && (
        <Notice kind="warning">
          <strong>Falta guardar o código de recuperação.</strong> Você não confirmou que guardou o último. Sem ele, quem esquece o PIN perde os dados.
          {' '}<button type="button" className="sec-inline-link" onClick={() => setAction('code')}>Criar um código novo</button>
        </Notice>
      )}

      {hasPin && settings && (
        <>
          <button type="button" className="btn-ghost sec-btn-icon sec-wide" onClick={() => { lockNow().catch(report) }}>
            <LockKeyhole size={16} aria-hidden />Bloquear agora
          </button>

          <div className="sec-rows">
            {(biometric || hasBiometric) && (
              <button type="button" role="switch" aria-checked={hasBiometric} className="sec-row" onClick={toggleBiometric}>
                <span className="sec-row-icon" aria-hidden><Fingerprint size={18} /></span>
                <span className="sec-row-text">
                  <strong>Abrir com {biometricName(biometric)}</strong>
                  <span>{hasBiometric ? 'Ligado. O PIN também funciona.' : 'Desligado. Hoje abre só com o PIN.'}</span>
                </span>
                <span className="sec-switch" aria-hidden />
              </button>
            )}
            <Row icon={<KeyRound size={18} />} title="Trocar PIN" hint="Cria também um novo código de recuperação." onClick={() => setAction('change')} />
            <Row icon={<LifeBuoy size={18} />} title="Novo código de recuperação" hint="Para quem perdeu o código ou acha que alguém viu." onClick={() => setAction('code')} />
            <Row icon={<ShieldOff size={18} />} title="Tirar o PIN" hint="O app volta a abrir direto." onClick={() => setAction('remove')} />
          </div>

          <div>
            <label htmlFor={`${id}-tempo`} className="field-label">Bloquear depois de sair do app</label>
            <select
              id={`${id}-tempo`} className="fin-select" disabled={update.isPending}
              value={LOCK_OPTIONS.some((o) => o.seconds === settings.autolock_seconds) ? settings.autolock_seconds : 60}
              onChange={(e) => { update.mutateAsync({ autolock_seconds: Number(e.target.value) }).catch(report) }}
            >
              {LOCK_OPTIONS.map((o) => <option key={o.seconds} value={o.seconds}>{o.label}</option>)}
            </select>
            <p className="field-hint">Com o app aberto e parado, ele bloqueia sozinho depois de 5 minutos.</p>
          </div>
        </>
      )}

      {!protectedStorage && (
        <Notice kind="warning">O navegador não garantiu que vai manter os dados se faltar espaço no aparelho. Instale o app na Tela de Início e mantenha uma cópia de segurança em dia.</Notice>
      )}

      <details className="sec-details">
        <summary>Como seus dados são protegidos</summary>
        <ul>
          <li>Tudo fica em um arquivo criptografado (AES-256) neste aparelho. Nada é enviado pela internet.</li>
          <li>{hasPin ? 'O PIN faz parte da chave. Ele não é guardado em lugar nenhum e, sem ele, o arquivo não abre.' : 'Hoje a chave fica guardada no próprio aparelho. Com um PIN, ela passa a depender de algo que só você sabe.'}</li>
          <li>Depois de 5 erros seguidos no PIN, o app faz esperar cada vez mais. Seus dados nunca são apagados por erro de PIN.</li>
          <li>Se você perder o PIN, o código de recuperação e as cópias, ninguém consegue abrir os dados.</li>
        </ul>
      </details>

      {action && <PinDialog action={action} biometric={biometricName(biometric)} onClose={close} />}
    </section>
  )
}
