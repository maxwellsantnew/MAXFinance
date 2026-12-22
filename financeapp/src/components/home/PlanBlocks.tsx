import Link from 'next/link'
import { CircleCheck, CreditCard, HandCoins, Info, ReceiptText, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useMonthHref } from '@/hooks/useSelectedMonth'
import { CATEGORY_ICONS } from '@/lib/categories'
import { currentMonthKey, monthLabel, type MonthKey } from '@/lib/dates'
import type { Insight } from '@/lib/engine/summary'
import {
  useFreedomLine, useGoals, useLimits, useMonth, useMonthInsights, useUpcomingDues,
} from '@/lib/queries'
import FreedomRing from '@/components/plans/FreedomRing'
import { capitalize, freeMonth, friendlyDate, limitStatus, milestones, plural } from '@/components/plans/logic'
import { BigMoney, Meter, useMoneyText } from '@/components/plans/parts'
import HomeCard from './HomeCard'

interface DueItem { id: string; label: string; due_on: string; amount_cents: number; icon: LucideIcon; href: string }

const DUE_KINDS: Record<string, { icon: LucideIcon; href: string }> = {
  bill: { icon: ReceiptText, href: '/contas' },
  invoice: { icon: CreditCard, href: '/bancos' },
  debt: { icon: HandCoins, href: '/planos#dividas' },
}

/** O que vence nos próximos 30 dias ou, em outro mês, as contas daquele mês. */
export function DuesBlock({ month, simple }: { month: MonthKey; simple: boolean }) {
  const href = useMonthHref()
  const money = useMoneyText()
  const overview = useMonth(month)
  const upcoming = useUpcomingDues().data ?? []
  const current = month === currentMonthKey()
  const today = overview.data?.today ?? ''

  const items: DueItem[] = current
    ? upcoming.map((d) => ({ ...d, due_on: d.due_on ?? today, ...(DUE_KINDS[d.kind] ?? DUE_KINDS.bill) }))
    : (overview.data?.bills ?? []).filter((b) => b.status === 'pending')
      .map((b) => ({ id: b.id, label: b.bill.name, due_on: b.due_on, amount_cents: b.amount_cents, icon: ReceiptText, href: href('/contas') }))
  if (items.length === 0) {
    if (!current || (overview.data?.bills.length ?? 0) === 0) return null
    return (
      <HomeCard id="pendentes" title="Contas a pagar">
        <p className="flex items-center gap-2 text-sm text-soft"><CircleCheck size={18} className="text-positive flex-shrink-0" aria-hidden />Nada vence nos próximos 30 dias.</p>
      </HomeCard>
    )
  }
  const shown = items.slice(0, simple ? 3 : 5)
  const total = items.reduce((sum, i) => sum + i.amount_cents, 0)
  const late = items.filter((i) => i.due_on < today)
  return (
    <HomeCard id="pendentes" title={!current ? `Contas de ${monthLabel(month, 'long').split(' ')[0]}` : simple ? 'A pagar nos próximos 30 dias' : 'A pagar'} href={href('/contas')} linkLabel="Ver contas">
      {!simple && <><BigMoney cents={total} /><p className="card-lead">{current ? 'nos próximos 30 dias' : 'ainda sem marcar como pagas'}</p></>}
      {late.length > 0 && (
        <p className="due-late"><TriangleAlert size={16} aria-hidden />{late.length === 1 ? 'Uma já venceu' : `${late.length} já venceram`}: {money(late.reduce((sum, i) => sum + i.amount_cents, 0))}</p>
      )}
      <ul className="rows">
        {shown.map((item) => {
          const overdue = item.due_on < today
          const Icon = item.icon
          return (
            <li key={item.id}>
              <Link href={item.href}>
                <span className="line-icon" aria-hidden><Icon size={18} /></span>
                <span className="row-name">
                  {item.label}
                  <span className={overdue ? 'row-detail text-negative' : 'row-detail'}>
                    {overdue ? `venceu ${friendlyDate(item.due_on)}` : item.due_on === today ? 'vence hoje' : friendlyDate(item.due_on)}
                  </span>
                </span>
                <span className="row-value">{money(item.amount_cents)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
      {items.length > shown.length && <p className="card-lead">e mais {plural(items.length - shown.length, 'conta', 'contas')}</p>}
    </HomeCard>
  )
}

export function FreedomBlock() {
  const money = useMoneyText()
  const line = useFreedomLine().data
  if (!line?.has_commitments) return null
  const until = freeMonth(line)
  const [next] = milestones(line)
  return (
    <HomeCard id="liberdade" title="Linha da liberdade" href="/planos#liberdade" linkLabel="Ver linha">
      <div className="freedom-mini">
        <FreedomRing progress={next?.progress ?? 0} size={64} />
        <div className="min-w-0">
          {until ? (
            <p className="freedom-mini-title">{line.endless.length > 0 ? 'Quase tudo acaba' : 'Livre'} em {monthLabel(until, 'long')}</p>
          ) : (
            <p className="freedom-mini-title">Há dívida que não acaba</p>
          )}
          {next && (
            <p className="card-lead">
              Primeiro alívio em {monthLabel(next.month, 'long')}: {next.events.map((e) => e.label).join(' e ')}, {money(next.freed_cents)} a mais por mês.
            </p>
          )}
          {line.endless.length > 0 && (
            <p className="card-lead text-warning">{line.endless.map((e) => e.label).join(', ')}: a parcela não cobre os juros.</p>
          )}
        </div>
      </div>
    </HomeCard>
  )
}

export function GoalsBlock() {
  const money = useMoneyText()
  const goals = (useGoals().data ?? []).filter((g) => !g.archived)
  if (goals.length === 0) return null
  return (
    <HomeCard id="metas" title={goals.length === 1 ? 'Sua meta' : 'Suas metas'} href="/planos#metas" linkLabel="Ver metas">
      <ul className="space-y-4">
        {goals.slice(0, 3).map((g) => (
          <li key={g.id}>
            <p className="meter-head"><span className="row-name"><span aria-hidden>{g.icon}</span> {g.name}</span><strong>{g.percent}%</strong></p>
            <Meter percent={g.percent} tone={g.missing_cents === 0 ? 'positive' : 'accent'} label={`Meta ${g.name}`} />
            <p className="meter-text">{g.missing_cents === 0 ? 'Meta alcançada' : `${money(g.saved_cents)} de ${money(g.target_cents)}`}</p>
          </li>
        ))}
      </ul>
    </HomeCard>
  )
}

export function LimitsBlock({ month }: { month: MonthKey }) {
  const money = useMoneyText()
  const limits = useLimits(month).data ?? []
  if (limits.length === 0) return null
  return (
    <HomeCard id="limites" title="Limites do mês" href="/planos#limites" linkLabel="Ver limites">
      <ul className="space-y-4">
        {limits.slice(0, 3).map((l) => {
          const status = limitStatus(l, money)
          return (
            <li key={l.category}>
              <p className="meter-head"><span className="row-name"><span aria-hidden>{CATEGORY_ICONS[l.category]}</span> {capitalize(l.category)}</span><strong>{l.percent}%</strong></p>
              <Meter percent={l.percent} tone={status.tone} label={`Limite de ${l.category}`} />
              <p className="meter-text">{status.text}</p>
            </li>
          )
        })}
      </ul>
    </HomeCard>
  )
}

const INSIGHT_ICONS: Record<Insight['tone'], { icon: LucideIcon; color: string }> = {
  good: { icon: CircleCheck, color: 'text-positive' },
  warn: { icon: TriangleAlert, color: 'text-warning' },
  info: { icon: Info, color: 'text-info' },
}

export function InsightsBlock({ month, simple }: { month: MonthKey; simple: boolean }) {
  const insights = useMonthInsights(month).data ?? []
  if (insights.length === 0) return null
  return (
    <HomeCard id="mensagem" title="O que vale saber">
      <ul className="insights">
        {insights.slice(0, simple ? 2 : 4).map((i) => {
          const { icon: Icon, color } = INSIGHT_ICONS[i.tone]
          return <li key={i.text}><Icon size={18} className={color} aria-hidden /><span>{i.text.replace(/R\$ /g, 'R$\u00a0')}</span></li>
        })}
      </ul>
    </HomeCard>
  )
}
