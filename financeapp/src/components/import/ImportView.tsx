import Link from 'next/link'
import { useCallback, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import type { StatementFile } from '@/lib/engine/importers'
import type { Source } from '@/components/ui/SourceSelect'
import FileStep from './FileStep'
import ImportDone, { type ImportSummary } from './ImportDone'
import ReviewStep from './ReviewStep'

export interface Statement {
  name: string
  /** O texto fica só na memória, para ler de novo se a pessoa disser como são os valores. */
  text: string
  content: StatementFile
  target: Source
}

/** Importar extrato: escolher o arquivo, conferir e gravar. Tudo no aparelho. */
export default function ImportView() {
  const [statement, setStatement] = useState<Statement | null>(null)
  const [done, setDone] = useState<ImportSummary | null>(null)
  const restart = useCallback(() => { setStatement(null); setDone(null); window.scrollTo(0, 0) }, [])
  const finish = useCallback((summary: ImportSummary) => { setStatement(null); setDone(summary); window.scrollTo(0, 0) }, [])

  return (
    <div className="page import-page">
      <div>
        <Link href="/gastos" className="link-btn"><ChevronLeft size={18} aria-hidden /> Gastos</Link>
        <h1 className="text-xl font-bold">Importar extrato</h1>
      </div>
      {done ? <ImportDone summary={done} onRestart={restart} />
        : statement ? <ReviewStep statement={statement} onDone={finish} onBack={restart} />
          : <FileStep onRead={(s) => { setStatement(s); window.scrollTo(0, 0) }} />}
    </div>
  )
}
