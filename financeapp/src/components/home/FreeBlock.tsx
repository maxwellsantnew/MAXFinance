import { useCallback, useState } from 'react'
import { ChevronRight, CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react'
import { BigMoney, useMoneyText } from '@/components/plans/parts'
import { useFreeUntilPayday } from '@/lib/queries'
import FreeExplain from './FreeExplain'
import IncomeButton from './IncomeButton'
import UnconfirmedIncomes from './UnconfirmedIncomes'
import { freeParts, freeText } from './logic'

const PARTS = [
  { key: 'committed', label: 'Compromissos' }, { key: 'margin', label: 'Folga' }, { key: 'free', label: 'Livre' }, { key: 'missing', label: 'O que falta' },
] as const
const ICONS = { ok: CircleCheck, tight: TriangleAlert, short: CircleAlert }

/** O cartão principal do Início: quanto dá para gastar até o próximo salário. */
export default function FreeBlock({ simple }: { simple: boolean }) {
  const { data: free } = useFreeUntilPayday()
  const money = useMoneyText()
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  if (!free) return <div className="shimmer rounded-2xl h-56" aria-label="Carregando" />

  const { title, cents, tone, until } = freeText(free)
  const parts = freeParts(free)
  const Icon = ICONS[tone]

  return (
    <section className={`glass rounded-2xl free free-${tone}`} aria-labelledby="livre-titulo">
      <h2 id="livre-titulo" className="free-title"><Icon size={18} aria-hidden />{title}</h2>
      <BigMoney cents={cents} size="hero" />

      {tone === 'ok' && (
        <p className="free-lead"><strong>{money(free.per_day_cents)} por dia</strong> {until}</p>
      )}
      {tone === 'tight' && (
        <p className="free-lead">Dá para chegar {until}, mas sem a folga de {money(free.margin_cents)} para imprevistos.</p>
      )}
      {tone === 'short' && (
        <p className="free-lead">O que vence {until} passa do dinheiro que está nas suas contas hoje.</p>
      )}

      {!simple && tone === 'ok' && free.range.high > free.range.low && (
        <p className="free-range">Pode chegar a {money(free.range.high)} se você usar também a folga para imprevistos.</p>
      )}

      {!simple && (
        <div className="split" aria-hidden>
          <div className="split-bar">
            {PARTS.map(({ key }) => parts[key] > 0 && <span key={key} className={`split-${key}`} style={{ flexGrow: parts[key] }} />)}
          </div>
          <ul>
            {PARTS.map(({ key, label }) => parts[key] > 0 && <li key={key}><i className={`split-${key}`} />{key === 'committed' && tone === 'short' ? 'O que dá para pagar' : label}</li>)}
          </ul>
        </div>
      )}

      <UnconfirmedIncomes free={free} />
      {free.payday_assumed && (
        <div className="free-assumed">
          <p>Sem uma renda cadastrada, a conta vai só até o fim do mês.</p>
          <IncomeButton className="chip" label="Cadastrar renda" />
        </div>
      )}

      <button type="button" className="free-explain" onClick={() => setOpen(true)}>
        <span>Ver a conta</span><ChevronRight size={18} aria-hidden />
      </button>
      <FreeExplain free={free} open={open} onClose={close} />
    </section>
  )
}
