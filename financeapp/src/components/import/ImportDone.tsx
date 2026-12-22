import Link from 'next/link'
import { useCallback, useState } from 'react'
import { CircleCheck, Undo2 } from 'lucide-react'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { formatDateBR, monthKey, type ISODate } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useChange } from '@/lib/queries'
import { useUI } from '@/lib/store'
import { undoImport } from './review'

export interface ImportSummary {
  ids: string[]
  name: string
  card: boolean
  first: ISODate
  last: ISODate
  skipped: number
}

export default function ImportDone({ summary, onRestart }: { summary: ImportSummary; onRestart: () => void }) {
  const { ids, name, card, first, last, skipped } = summary
  const undo = useChange(undoImport)
  const toast = useUI((s) => s.toast)
  const [asking, setAsking] = useState(false)
  const close = useCallback(() => setAsking(false), [])

  const confirm = async () => {
    try {
      await undo.mutateAsync(ids)
      toast('Importação desfeita.')
      onRestart()
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <section className="glass rounded-2xl p-5 space-y-4 text-center" role="status">
      <CircleCheck size={44} aria-hidden className="mx-auto text-positive" />
      <div>
        <h2 className="text-lg font-bold">{ids.length === 1 ? '1 lançamento importado' : `${ids.length.toLocaleString('pt-BR')} lançamentos importados`}</h2>
        <p className="text-sm text-soft mt-1">
          Em {name}, {first === last ? `de ${formatDateBR(first)}` : `de ${formatDateBR(first)} a ${formatDateBR(last)}`}.
          {skipped > 0 && ` ${skipped === 1 ? '1 linha ficou de fora' : `${skipped.toLocaleString('pt-BR')} linhas ficaram de fora`}.`}
        </p>
      </div>
      <p className="text-sm text-soft">
        {card ? 'Confira o total da fatura em ' : 'Confira se o saldo bate com o do banco em '}
        <Link href="/bancos" className="underline font-semibold text-accent">Bancos</Link>
        {card ? '.' : '. Se não bater, use "Ajustar saldo".'}
      </p>
      <div className="space-y-2">
        <Link href={`/gastos?mes=${monthKey(last)}`} className="btn-primary w-full flex items-center justify-center">Ver em Gastos</Link>
        <button type="button" className="btn-ghost w-full" onClick={onRestart}>Importar outro arquivo</button>
        <button type="button" className="link-btn" onClick={() => setAsking(true)}><Undo2 size={16} aria-hidden /> Desfazer esta importação</button>
      </div>
      <ConfirmDialog open={asking} title="Desfazer a importação?" message={`${ids.length === 1 ? 'O lançamento que entrou agora sai' : `Os ${ids.length.toLocaleString('pt-BR')} lançamentos que entraram agora saem`} do app. O arquivo do banco continua com você.`}
        confirmLabel="Desfazer" danger busy={undo.isPending} onConfirm={confirm} onCancel={close} />
    </section>
  )
}
