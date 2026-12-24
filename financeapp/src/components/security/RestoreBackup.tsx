import { useEffect, useId, useRef, useState } from 'react'
import { FileLock2, FolderOpen } from 'lucide-react'
import { formatDateBR } from '@/lib/dates'
import type { VaultData } from '@/lib/engine/schema'
import { errorMessage } from '@/lib/errors'
import { getVault } from '@/lib/vault/client'
import { pickFile, readTextFile } from '@/lib/vault/files'
import { formatMoment } from './backup-status'
import { useBusy } from './busy'
import Notice from './Notice'
import { openCopy, recognizeFile, restoredData, summarize, type DataSummary } from './open-file'
import PasswordField from './PasswordField'
import PinEntry from './PinEntry'
import Stage from './Stage'

export type RestoreSource = 'backup' | 'online'

interface Props {
  /** O que a pessoa disse que tem. O arquivo é reconhecido sozinho, seja qual for. */
  source?: RestoreSource
  /** Dados que existem hoje e vão ser trocados, para comparar. */
  current?: VaultData | null
  /** O que se perde ao continuar. Exige marcar que entendeu. */
  warning?: string
  confirmLabel: string
  busyLabel?: string
  askPin?: boolean
  onData: (data: VaultData, from: RestoreSource) => Promise<void> | void
}

const HELP: Record<RestoreSource, string> = {
  backup: 'Escolha o arquivo da cópia. O nome termina em .maxbackup e ele costuma estar no app Arquivos, no iCloud Drive ou nos Downloads.',
  online: 'No site antigo, abra Configurações e toque em "Baixar meus dados". Depois escolha aqui o arquivo, que começa com maxfinance-meus-dados.',
}

function Summary({ found, current }: { found: DataSummary; current: DataSummary | null }) {
  const period = (s: DataSummary) => (s.first && s.last ? `${formatDateBR(s.first)} a ${formatDateBR(s.last)}` : 'sem lançamentos')
  const rows: Array<[string, (s: DataSummary) => string | number]> = [
    ['Contas', (s) => s.accounts], ['Cartões', (s) => s.cards], ['Lançamentos', (s) => s.transactions],
    ['Contas e rendas fixas', (s) => s.fixed], ['Metas e dívidas', (s) => s.plans], ['Período', period],
  ]
  return (
    <table className="sec-table">
      <thead>
        <tr><th scope="col"><span className="sr-only">Item</span></th><th scope="col">No arquivo</th>{current && <th scope="col">Aqui hoje</th>}</tr>
      </thead>
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label}><th scope="row">{label}</th><td>{value(found)}</td>{current && <td>{value(current)}</td>}</tr>
        ))}
      </tbody>
    </table>
  )
}

/** Trazer dados de um arquivo: escolher, abrir com a senha, ver o que há dentro e confirmar. */
export default function RestoreBackup({ source = 'backup', current, warning, confirmLabel, busyLabel = 'Guardando…', askPin, onData }: Props) {
  const id = useId()
  const [step, setStep] = useState<'pick' | 'password' | 'summary' | 'pin'>('pick')
  const [fileName, setFileName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [found, setFound] = useState<{ data: VaultData; from: RestoreSource; madeAt: string | null } | null>(null)
  const [understood, setUnderstood] = useState(false)
  const text = useRef('')
  const { busy, run } = useBusy()
  useEffect(() => () => { text.current = '' }, [])

  const attempt = (work: () => Promise<void>) => run(async () => {
    setError(null)
    try {
      await work()
    } catch (e) {
      setError(errorMessage(e))
    }
  })

  const choose = async () => {
    const file = await pickFile()
    if (!file) return
    await attempt(async () => {
      const content = await readTextFile(file)
      const recognized = recognizeFile(content)
      setFileName(file.name)
      setPassword('')
      if (recognized.kind === 'online') {
        setFound({ data: recognized.data, from: 'online', madeAt: null })
        return setStep('summary')
      }
      text.current = content
      setStep('password')
    })
  }
  const open = () => attempt(async () => {
    const copy = await openCopy(text.current, password)
    text.current = ''
    setPassword('')
    setFound({ data: restoredData(copy), from: 'backup', madeAt: copy.created_at })
    setStep('summary')
  })
  const deliver = async () => { if (found) await onData(found.data, found.from) }

  if (step === 'pin') {
    return (
      <Stage key="pin" label="Confirme com o PIN">
        <p className="sec-lead">Digite seu PIN para trocar os dados deste aparelho pelos da cópia.</p>
        <PinEntry guarded submitLabel={confirmLabel} busyLabel={busyLabel} onSubmit={async (pin) => {
          await getVault().confirmPin(pin)
          await deliver()
        }} />
      </Stage>
    )
  }
  if (step === 'summary' && found) {
    const name = found.data.display_name
    return (
      <Stage key="resumo" label="O que há no arquivo">
        <p className="sec-lead">
          {found.madeAt ? <>Cópia feita em <strong>{formatMoment(found.madeAt)}</strong>{name && <>, de <strong>{name}</strong></>}.</>
            : <>Dados da versão com login{name && <>, de <strong>{name}</strong></>}. Confira antes de continuar.</>}
        </p>
        <Summary found={summarize(found.data)} current={current ? summarize(current) : null} />
        {warning && (
          <>
            <Notice kind="warning">{warning}</Notice>
            <label className="sec-check">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
              <span>Entendi e quero trocar</span>
            </label>
          </>
        )}
        {error && <Notice kind="error">{error}</Notice>}
        <button type="button" className="btn-primary sec-wide" disabled={busy || (!!warning && !understood)}
          onClick={() => (askPin ? setStep('pin') : void attempt(deliver))}>
          {busy ? busyLabel : confirmLabel}
        </button>
        <button type="button" className="btn-ghost sec-wide" onClick={() => { setFound(null); setStep('pick') }} disabled={busy}>Escolher outro arquivo</button>
      </Stage>
    )
  }
  if (step === 'password') {
    return (
      <Stage key="senha" label="Abrir com a senha" onSubmit={open}>
        <p className="sec-file"><FileLock2 size={20} aria-hidden /><span>{fileName}</span></p>
        <PasswordField
          id={id} label="Senha da cópia" value={password} onChange={(v) => { setPassword(v); setError(null) }} autoComplete="current-password"
          error={error} hint="É a senha que você criou para esta cópia. Não é o PIN."
        />
        <button type="submit" className="btn-primary sec-wide" disabled={busy || password === ''}>{busy ? 'Abrindo…' : 'Abrir cópia'}</button>
        <button type="button" className="btn-ghost sec-wide" onClick={() => { setError(null); setStep('pick') }} disabled={busy}>Escolher outro arquivo</button>
      </Stage>
    )
  }
  return (
    <Stage key="arquivo" label="Escolher arquivo">
      <p className="sec-lead">{HELP[source]}</p>
      {error && <Notice kind="error">{error}</Notice>}
      <button type="button" className="btn-primary sec-btn-icon sec-wide" onClick={() => void choose()} disabled={busy}>
        <FolderOpen size={18} aria-hidden />{busy ? 'Lendo…' : 'Escolher arquivo'}
      </button>
    </Stage>
  )
}
