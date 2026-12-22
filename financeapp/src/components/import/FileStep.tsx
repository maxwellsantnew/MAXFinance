import Link from 'next/link'
import { useState } from 'react'
import { FolderOpen, Lock } from 'lucide-react'
import Notice from '@/components/security/Notice'
import { decodeStatement, MAX_IMPORT_BYTES, parseStatement } from '@/lib/engine/importers'
import { AppError, errorMessage } from '@/lib/errors'
import { useAccounts, useCards } from '@/lib/queries'
import { getVault } from '@/lib/vault/client'
import { pickFile } from '@/lib/vault/files'
import { guessTarget } from './review'
import type { Statement } from './ImportView'

const MAX_LINES = 20_000

async function read(file: File): Promise<Statement> {
  if (file.size === 0) throw new AppError('validation', 'Este arquivo está vazio. Baixe o extrato de novo no app do banco.')
  if (file.size > MAX_IMPORT_BYTES) throw new AppError('validation', 'Este arquivo passa de 10 MB. Baixe um período menor, como um mês por vez.')
  const bytes = await file.arrayBuffer().catch(() => {
    throw new AppError('validation', 'Não foi possível ler o arquivo. Se ele está na nuvem, baixe para o aparelho e tente de novo.')
  })
  const text = decodeStatement(new Uint8Array(bytes))
  const rows = parseStatement(text)
  if (rows.length >= MAX_LINES) throw new AppError('validation', 'Este arquivo tem lançamentos demais. Baixe um período menor, como um ano por vez.')
  const data = getVault().getState().data
  return { name: file.name, rows, target: data ? guessTarget(data, text) : null }
}

export default function FileStep({ onRead }: { onRead: (statement: Statement) => void }) {
  const [error, setError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const nowhere = ![...(useAccounts().data ?? []), ...(useCards().data ?? [])].some((s) => !s.archived)

  const choose = async () => {
    setError(null)
    const file = await pickFile()
    if (!file) return
    setReading(true)
    try {
      onRead(await read(file))
    } catch (e) {
      setError(errorMessage(e))
      setReading(false)
    }
  }

  return (
    <>
      <section className="glass rounded-2xl p-4 space-y-4">
        <p className="text-sm text-soft leading-relaxed">Traga os lançamentos do banco de uma vez. Você confere a lista antes de gravar, e o que já existe não entra de novo.</p>
        {nowhere && <Notice kind="warning">Antes, <Link href="/bancos" className="underline font-semibold">cadastre a conta ou o cartão</Link> deste extrato. Assim o app sabe onde guardar os lançamentos.</Notice>}
        {error && <Notice kind="error">{error}</Notice>}
        <button type="button" className="btn-primary w-full flex items-center justify-center gap-2" onClick={choose} disabled={reading || nowhere}>
          <FolderOpen size={18} aria-hidden /> {reading ? 'Lendo o arquivo…' : 'Escolher arquivo OFX ou CSV'}
        </button>
        <p className="flex gap-2 text-xs text-muted"><Lock size={14} aria-hidden className="flex-shrink-0 mt-0.5" /> O arquivo é lido aqui no aparelho e não vai para lugar nenhum.</p>
      </section>

      <section className="glass rounded-2xl p-4 space-y-3" aria-labelledby="como-baixar">
        <h2 id="como-baixar" className="font-bold">Como baixar o extrato no banco</h2>
        <ol className="steps">
          <li>Abra o app ou o site do seu banco e entre em <strong>Extrato</strong> ou em <strong>Fatura</strong>.</li>
          <li>Procure <strong>Exportar</strong>, <strong>Compartilhar</strong> ou <strong>Salvar extrato</strong>.</li>
          <li>Escolha o período e o formato <strong>OFX</strong>. Se não tiver, escolha <strong>CSV</strong>.</li>
          <li>Salve em Arquivos e volte aqui. Alguns bancos mandam por e-mail: baixe o anexo.</li>
        </ol>
        <p className="field-hint">PDF não funciona: ele é feito para ler, não para importar. O arquivo do banco não tem senha. Depois de importar, você pode apagar.</p>
      </section>
    </>
  )
}
