import { useEffect, useId, useRef, useState } from 'react'
import { FileLock2, FolderOpen } from 'lucide-react'
import { errorMessage } from '@/lib/errors'
import { looksLikeBackup } from '@/lib/vault/backup'
import { change, getVault } from '@/lib/vault/client'
import { VaultError } from '@/lib/vault/errors'
import { pickFile, readTextFile } from '@/lib/vault/files'
import { formatMoment, plural } from './backup-status'
import { useBusy } from './busy'
import Notice from './Notice'
import { openCopy } from './open-file'
import PasswordField from './PasswordField'
import Stage from './Stage'
import VaultRing from './VaultRing'

type Result = { same: true; at: string; transactions: number } | { same: false; madeAt: string; transactions: number }

/** Conferir cópia: abre o arquivo salvo de verdade e compara com o que o app gerou. */
export default function VerifyBackup({ onClose }: { onClose: () => void }) {
  const id = useId()
  const [step, setStep] = useState<'pick' | 'password' | 'result'>('pick')
  const [fileName, setFileName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const text = useRef('')
  const { busy, run } = useBusy()
  const expected = getVault().getState().data?.backup ?? null
  useEffect(() => () => { text.current = '' }, [])

  const choose = async () => {
    const file = await pickFile()
    if (!file) return
    setError(null)
    try {
      const content = await readTextFile(file)
      if (!looksLikeBackup(content)) throw new VaultError('invalid_file')
      text.current = content
      setFileName(file.name)
      setPassword('')
      setStep('password')
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  const check = () => run(async () => {
    setError(null)
    try {
      const copy = await openCopy(text.current, password)
      const transactions = copy.data.transactions.length
      const at = new Date().toISOString()
      const same = await change((draft) => {
        if (draft.backup?.digest !== copy.digest) return false
        draft.backup.verified_at = at
        return true
      })
      setPassword('')
      text.current = ''
      setResult(same ? { same, at, transactions } : { same, madeAt: copy.created_at, transactions })
      setStep('result')
    } catch (e) {
      setError(errorMessage(e))
    }
  })

  if (step === 'result' && result) {
    return (
      <Stage key="resultado" label={result.same ? 'Cópia conferida' : 'É outra cópia'}>
        {result.same ? (
          <div className="sec-result" role="status">
            <VaultRing size={72} />
            <p className="sec-pin-title">Cópia conferida</p>
            <p className="sec-status-text">
              Conferida em {formatMoment(result.at)}, com {plural(result.transactions, 'lançamento', 'lançamentos')}. O arquivo abre e está igual ao que foi guardado.
            </p>
          </div>
        ) : (
          <>
            <Notice kind="warning"><strong>Este arquivo abre, mas é outra cópia.</strong></Notice>
            <p className="sec-lead">
              Ela foi feita em {formatMoment(result.madeAt)} e tem {plural(result.transactions, 'lançamento', 'lançamentos')}.
              {expected ? ` A última que você guardou é de ${formatMoment(expected.created_at)}.` : ' Neste aparelho ainda não foi feita nenhuma cópia.'}
            </p>
            {expected && <button type="button" className="btn-primary sec-wide" onClick={() => setStep('pick')}>Escolher outro arquivo</button>}
          </>
        )}
        <button type="button" className={`${result.same ? 'btn-primary' : 'btn-ghost'} sec-wide`} onClick={onClose}>{result.same ? 'Concluir' : 'Fechar'}</button>
      </Stage>
    )
  }
  if (step === 'password') {
    return (
      <Stage key="senha" label="Abrir com a senha" onSubmit={() => void check()}>
        <p className="sec-file"><FileLock2 size={20} aria-hidden /><span>{fileName}</span></p>
        <PasswordField id={id} label="Senha da cópia" value={password} onChange={(v) => { setPassword(v); setError(null) }} autoComplete="current-password"
          error={error} hint="Digite de memória ou busque onde você guardou: é o teste de verdade." />
        <button type="submit" className="btn-primary sec-wide" disabled={busy || password === ''}>{busy ? 'Conferindo…' : 'Conferir cópia'}</button>
        <button type="button" className="btn-ghost sec-wide" onClick={() => { setError(null); setStep('pick') }} disabled={busy}>Escolher outro arquivo</button>
      </Stage>
    )
  }
  return (
    <Stage key="arquivo" label="Escolher arquivo">
      <p className="sec-lead">
        Escolha o arquivo no lugar onde você guardou.{expected && ` A última cópia foi feita em ${formatMoment(expected.created_at)}.`}
      </p>
      {error && <Notice kind="error">{error}</Notice>}
      <button type="button" className="btn-primary sec-btn-icon sec-wide" onClick={() => void choose()}><FolderOpen size={18} aria-hidden />Escolher arquivo</button>
    </Stage>
  )
}
