import Link from 'next/link'
import { useState, type CSSProperties } from 'react'
import { CreditCard, HandCoins, Infinity as Endless, KeyRound, ReceiptText, type LucideIcon } from 'lucide-react'
import { monthDiff, monthLabel, type MonthKey } from '@/lib/dates'
import { useDebts, useFreedomLine, type FreedomLine } from '@/lib/queries'
import FreedomRing from './FreedomRing'
import { capitalize, freeMonth, milestones, plural, type Milestone } from './logic'
import { EmptyState, SectionHead, useMoneyText } from './parts'

const KINDS: Record<FreedomLine['events'][number]['kind'], { icon: LucideIcon; last: string }> = {
  installment: { icon: CreditCard, last: 'última parcela' },
  debt: { icon: HandCoins, last: 'última parcela' },
  bill: { icon: ReceiptText, last: 'último pagamento' },
}

const monthName = (month: MonthKey) => monthLabel(month, 'long').split(' ')[0]

/** Degraus: quanto do dinheiro de cada mês já tem dono. Arraste ou use as setas para ver mês a mês. */
function Steps({ line, until }: { line: FreedomLine; until: MonthKey | null }) {
  const money = useMoneyText()
  const [at, setAt] = useState(0)
  const count = until ? monthDiff(line.months[0].month, until) + 1 : 12
  const months = line.months.slice(0, Math.max(2, count))
  const max = Math.max(...months.map((m) => m.committed_cents), 1)
  const index = Math.min(at, months.length - 1)
  const selected = months[index]
  const text = selected.committed_cents > 0
    ? `${capitalize(monthLabel(selected.month, 'long'))}: ${money(selected.committed_cents)} já têm dono`
    : `${capitalize(monthLabel(selected.month, 'long'))}: nada disso para pagar`
  return (
    <div className="steps">
      <div className="steps-bars">
        {months.map((m, i) => (
          <span key={m.month} className={i === index ? 'step-now' : undefined} style={{ height: `${Math.max(2, (m.committed_cents / max) * 100)}%` }} aria-hidden />
        ))}
        <input type="range" min={0} max={months.length - 1} value={index} onChange={(e) => setAt(Number(e.target.value))}
          aria-label="Mês" aria-valuetext={text} />
      </div>
      <p className="steps-text">{text}</p>
    </div>
  )
}

/** O fio que sai de um marco: grosso no começo, fino no fim, e mais longo quando a espera é maior. */
function thread(from: MonthKey, progress: number, next: Milestone | undefined): CSSProperties | undefined {
  if (!next) return undefined
  return { '--weight': `${3 + (1 - progress) * 11}px`, '--wait': `${Math.min(48, monthDiff(from, next.month) * 6)}px` } as CSSProperties
}

function Mark({ mark, line, previous, next }: { mark: Milestone; line: FreedomLine; previous: Milestone | undefined; next: Milestone | undefined }) {
  const money = useMoneyText()
  return (
    <li className={next ? 'mark' : 'mark mark-last'} style={thread(mark.month, mark.progress, next)}>
      <span className="mark-node"><FreedomRing progress={mark.progress} size={52} /></span>
      <div className="mark-body">
        <h3>{capitalize(monthLabel(mark.month, 'long'))}</h3>
        <p className="mark-freed">+ {money(mark.freed_cents)} <span>por mês</span></p>
        <ul>
          {mark.events.map((e) => {
            const { icon: Icon, last: lastText } = KINDS[e.kind]
            return (
              <li key={`${e.kind}:${e.id}`}>
                <Icon size={16} aria-hidden />
                <span><strong>{e.label}</strong> acaba<span className="mark-detail">
                  {lastText} em {monthName(e.last_month)}, {e.remaining_count === 1 ? 'falta 1' : `faltam ${e.remaining_count}`} ({money(e.remaining_cents)})
                </span></span>
              </li>
            )
          })}
        </ul>
        {next && previous && <p className="mark-sum">Somando, já são <strong>{money(mark.freed_so_far_cents)}</strong> por mês.</p>}
        {!next && (
          <p className="mark-end"><strong>{money(mark.freed_so_far_cents)} por mês</strong> voltam a ser seus daqui em diante.</p>
        )}
      </div>
    </li>
  )
}

function EndlessDebts({ line }: { line: FreedomLine }) {
  const money = useMoneyText()
  const debts = useDebts().data ?? []
  if (line.endless.length === 0) return null
  return (
    <section className="endless" aria-labelledby="sem-fim">
      <h3 id="sem-fim"><Endless size={20} aria-hidden />{line.endless.length === 1 ? 'Uma dívida não acaba assim' : `${line.endless.length} dívidas não acabam assim`}</h3>
      <ul>
        {line.endless.map((e) => {
          const interest = debts.find((d) => d.id === e.id)?.next?.interest_cents ?? 0
          return (
            <li key={e.id}><strong>{e.label}</strong>: só de juros são {money(interest)} por mês, e a parcela é de {money(e.monthly_cents)}. O que falta pagar nunca diminui.</li>
          )
        })}
      </ul>
      <p>O que costuma resolver: pedir ao banco uma parcela maior que os juros, trocar por um empréstimo com juro menor ou pagar um valor extra de uma vez.</p>
      <Link href="/planos#dividas" className="text-link">Ver em Dívidas</Link>
    </section>
  )
}

/** Linha da liberdade: cada marco é um mês em que algo termina e o dinheiro volta. */
export default function FreedomTimeline() {
  const money = useMoneyText()
  const line = useFreedomLine().data
  if (!line) return <div className="shimmer rounded-2xl h-56" aria-label="Carregando" />
  if (!line.has_commitments) {
    return (
      <EmptyState icon={<KeyRound size={26} />} title="Nada prendendo o seu dinheiro"
        action={<Link href="/planos#dividas" className="btn-ghost btn-link">Cadastrar uma dívida</Link>}>
        Você não tem parcelas, dívidas nem contas com data para acabar cadastradas. Quando tiver, esta linha mostra o mês em que cada uma termina e quanto volta a sobrar.
      </EmptyState>
    )
  }

  const marks = milestones(line)
  const until = freeMonth(line)
  return (
    <div className="freedom">
      <div className="space-y-4">
        <SectionHead title="Linha da liberdade">Quando cada parcela, dívida e conta termina, e quanto volta a sobrar para você.</SectionHead>
        <section className="glass rounded-2xl freedom-head" aria-label="Resumo">
          {until ? (
            <p className="freedom-headline">
              Em <em>{monthLabel(until, 'long')}</em> {line.endless.length > 0 ? 'termina tudo que tem data para acabar.' : 'você fica livre de tudo que tem data para acabar.'}
            </p>
          ) : (
            <p className="freedom-headline">Do jeito que está, ainda não há uma data para ficar livre.</p>
          )}
          {until && <p className="card-lead">Falta pagar {money(line.total_remaining_cents)} até lá, já com os juros. Depois, sobram {money(line.monthly_freed_cents)} a mais por mês.</p>}
          <Steps line={line} until={until} />
        </section>
        <EndlessDebts line={line} />
      </div>
      {marks.length > 0 && (
        <ol className="line" aria-label="Marcos">
          <li className="mark" style={thread(line.today.slice(0, 7), 0, marks[0])}>
            <span className="mark-node"><FreedomRing progress={0} size={52} /></span>
            <div className="mark-body">
              <h3>Hoje</h3>
              <p className="mark-detail">{money(line.monthly_freed_cents)} por mês em {plural(line.events.length, 'compromisso', 'compromissos')} com data para acabar</p>
            </div>
          </li>
          {marks.map((mark, i) => (
            <Mark key={mark.month} mark={mark} line={line} previous={marks[i - 1]} next={marks[i + 1]} />
          ))}
        </ol>
      )}
    </div>
  )
}
