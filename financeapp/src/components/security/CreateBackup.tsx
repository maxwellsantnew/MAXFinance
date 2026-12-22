import { useEffect, useId, useRef, useState } from 'react'
import { Check, Copy, Dices, FileLock2, HardDriveDownload } from 'lucide-react'
import { todayLocal } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { backupFileName, backupPasswordProblem, createBackup, suggestBackupPassword } from '@/lib/vault/backup'
import { change, getVault, useVaultState } from '@/lib/vault/client'
import { copyText, saveFile, usesShareSheet } from '@/lib/vault/files'
import { plural } from './backup-status'
import { useBusy } from './busy'
import Notice from './Notice'
import PasswordField from './PasswordField'
import PinEntry from './PinEntry'
import Stage from './Stage'

interface Prepared { name: string; text: string; created_at: string; digest: string; transactions: number }

/** Criar cópia: PIN (se houver), senha própria, preparar e só então salvar o arquivo. */
export default function CreateBackup({ onVerify, onClose }: { onVerify: () => void; onClose: () => void }) {
  const id = useId()
  const { hasPin } = useVaultState()
  const [step, setStep] = useState<'pin' | 'password' | 'save' | 'saved'>(hasPin ? 'pin' : 'password')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [suggested, setSuggested] = useState<string | null>(null)
  const [errors, setErrors] = useState<{ password?: string; again?: string; other?: string }>({})
  const [note, setNote] = useState<string | null>(null)
  const prepared = useRef<Prepared | null>(null)
  const { busy, run } = useBusy()
  const [share, setShare] = useState(false)
  useEffect(() => {
    setShare(usesShareSheet())
    return () => { prepared.current = null }
  }, [])

  const prepare = () => {
    const problem = backupPasswordProblem(password)
    if (problem) return setErrors({ password: problem })
    if (password !== again) return setErrors({ again: 'As duas senhas estão diferentes.' })
    setErrors({})
    void run(async () => {
      try {
        const data = getVault().getState().data
        if (!data) return onClose()
        const copy = await createBackup(data, password)
        prepared.current = { ...copy, name: backupFileName(todayLocal()), transactions: data.transactions.length }
        setPassword('')
        setAgain('')
        setSuggested(null)
        setNote(null)
        setStep('save')
      } catch (e) {
        setErrors({ other: errorMessage(e) })
      }
    })
  }

  const suggest = () => {
    const next = suggestBackupPassword()
    setSuggested(next)
    setPassword(next)
    setAgain(next)
    setErrors({})
    setNote(null)
  }
  const copySuggested = async () => setNote(await copyText(suggested ?? '') ? 'Senha copiada. Cole no seu app de senhas.' : 'Não deu para copiar. Anote a senha.')

  const save = async () => {
    const file = prepared.current
    if (!file) return
    setNote(null)
    setErrors({})
    try {
      // Sem nada antes: o iPhone só abre a janela de compartilhar logo depois do toque.
      if ((await saveFile(file.name, file.text)) === 'cancelled') return setNote('A janela fechou antes de salvar. Toque de novo quando quiser.')
      const { created_at, digest, transactions } = file
      await change((draft) => { draft.backup = { created_at, digest, transactions, verified_at: null } })
      setStep('saved')
    } catch (e) {
      setErrors({ other: errorMessage(e) })
    }
  }

  if (step === 'pin') {
    return (
      <Stage key="pin" label="Confirme com o PIN">
        <p className="sec-lead">A cópia leva todos os seus dados. Digite o PIN para continuar.</p>
        <PinEntry guarded submitLabel="Continuar" onSubmit={async (pin) => { await getVault().confirmPin(pin); setStep('password') }} />
      </Stage>
    )
  }
  if (step === 'password') {
    const strong = password !== '' && !backupPasswordProblem(password)
    return (
      <Stage key="senha" label="Criar senha" onSubmit={prepare}>
        <p className="sec-lead">Crie uma senha só para esta cópia. Junte algumas palavras e um número, como uma frase que só você sabe.</p>
        <PasswordField id={`${id}-senha`} label="Senha da cópia" value={password} autoComplete="new-password" error={errors.password}
          onChange={(v) => { setPassword(v); setSuggested(null); setErrors({}) }}
          hint={password === '' ? 'Pelo menos 12 caracteres.' : strong ? 'Boa senha.' : backupPasswordProblem(password) ?? undefined} />
        <PasswordField id={`${id}-de-novo`} label="Digite a senha de novo" value={again} autoComplete="new-password" error={errors.again}
          onChange={(v) => { setAgain(v); setErrors({}) }} />
        {suggested ? (
          <>
            <p className="sec-code" aria-label={`Senha sorteada: ${[...suggested].join(' ')}`}>{suggested.split('-').map((g, i) => <span key={i} aria-hidden>{g}</span>)}</p>
            <button type="button" className="btn-ghost sec-btn-icon sec-wide" onClick={() => void copySuggested()}><Copy size={16} aria-hidden />Copiar com os tracinhos</button>
            <p role="status" className="field-hint sec-center" hidden={!note}>{note}</p>
          </>
        ) : (
          <button type="button" className="btn-ghost sec-btn-icon sec-wide" onClick={suggest}><Dices size={16} aria-hidden />Sortear uma senha forte</button>
        )}
        <Notice kind="warning">Sem esta senha, a cópia não abre. Guarde no app de senhas ou anote.</Notice>
        {errors.other && <Notice kind="error">{errors.other}</Notice>}
        <button type="submit" className="btn-primary sec-wide" disabled={busy || password === '' || again === ''}>{busy ? 'Preparando…' : 'Preparar cópia'}</button>
      </Stage>
    )
  }
  if (step === 'save') {
    return (
      <Stage key="salvar" label="Salvar arquivo">
        <p className="sec-file"><FileLock2 size={20} aria-hidden /><span>{prepared.current?.name}<small>{plural(prepared.current?.transactions ?? 0, 'lançamento', 'lançamentos')}, criptografada</small></span></p>
        <p className="sec-lead">
          {share ? 'Escolha onde guardar. No iPhone, toque em "Salvar em Arquivos" e escolha o iCloud Drive.' : 'O arquivo vai para os seus Downloads. Depois, leve para um pendrive ou para a nuvem.'}
          {' '}Se o aparelho sumir, só vale a cópia que está fora dele.
        </p>
        {note && <Notice>{note}</Notice>}
        {errors.other && <Notice kind="error">{errors.other}</Notice>}
        <button type="button" className="btn-primary sec-btn-icon sec-wide" onClick={() => void save()}><HardDriveDownload size={18} aria-hidden />Salvar arquivo</button>
      </Stage>
    )
  }
  return (
    <Stage key="pronto" label="Falta conferir">
      <Notice kind="ok"><strong>Arquivo entregue.</strong> Falta conferir se ele abre mesmo.</Notice>
      <p className="sec-lead">Escolha o arquivo que você acabou de guardar e digite a senha. O app compara com os dados daqui e confirma se está tudo certo.</p>
      <button type="button" className="btn-primary sec-btn-icon sec-wide" onClick={onVerify}><Check size={18} aria-hidden />Conferir agora</button>
      <button type="button" className="btn-ghost sec-wide" onClick={onClose}>Conferir depois</button>
    </Stage>
  )
}
