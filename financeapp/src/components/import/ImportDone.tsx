import Link from 'next/link'
import { useCallback, useState } from 'react'
import { CircleCheck, Undo2 } from 'lucide-react'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { formatDateBR, monthKey, type ISODate } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useChange } from '@/lib/queries'
import { useUI } from '@/lib/store'
import { undoImport, type ImportResult } from './review'

export interface ImportSummary {
  result: ImportResult
  name: string
  card: boolean
  first: ISODate
  last: ISODate
  skipped: number
  unread: number
  /** Contas e rendas fixas que ficaram pagas ou recebidas. */
  settled: string[]
}

const number = (n: number) => n.toLocaleString('pt-BR')

function settledText(names: string[]): string {
  if (names.length === 1) return `${names[0]} saiu dos pendentes.`
  if (names.length > 3) return `${number(names.length)} contas e rendas fixas saíram dos pendentes.`
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]} saíram dos pendentes.`
}

export default function ImportDone({ summary, onRestart }: { summary: ImportSummary; onRestart: () => void }) {
  const { result, name, card, first, last, skipped, unread, settled } = summary
  const { ids } = result
  const undo = useChange(undoImport)
  const toast = useUI((s) => s.toast)
  const [asking, setAsking] = useState(false)
  const close = useCallback(() => setAsking(false), [])

  const confirm = async () => {
    try {
      await undo.mutateAsync(result)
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
        <h2 className="text-lg font-bold">{ids.length === 1 ? '1 lançamento importado' : `${number(ids.length)} lançamentos importados`}</h2>
        <p className="text-sm text-soft mt-1">
          Em {name}, {first === last ? `de ${formatDateBR(first)}` : `de ${formatDateBR(first)} a ${formatDateBR(last)}`}.
          {skipped > 0 && ` ${skipped === 1 ? '1 linha ficou de fora' : `${number(skipped)} linhas ficaram de fora`}.`}
        </p>
        {settled.length > 0 && <p className="text-sm text-soft mt-1">{settledText(settled)}</p>}
        {unread > 0 && (
          <p className="text-sm text-warning mt-1">
            {unread === 1 ? '1 linha do arquivo não foi lida e não entrou.' : `${number(unread)} linhas do arquivo não foram lidas e não entraram.`}
          </p>
        )}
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
      <ConfirmDialog open={asking} title="Desfazer a importação?" message={`${ids.length === 1 ? 'O lançamento que entrou agora sai' : `Os ${number(ids.length)} lançamentos que entraram agora saem`} do app.${settled.length > 0 ? ' As contas e rendas fixas voltam a ficar pendentes.' : ''} O arquivo do banco continua com você.`}
        confirmLabel="Desfazer" danger busy={undo.isPending} onConfirm={confirm} onCancel={close} />
    </section>
  )
}
