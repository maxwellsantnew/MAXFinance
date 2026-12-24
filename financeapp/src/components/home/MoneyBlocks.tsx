import { useMonthHref } from '@/hooks/useSelectedMonth'
import { CATEGORY_ICONS, institutionIcon, type Category } from '@/lib/categories'
import { currentMonthKey, formatDayMonth, monthLabel, type MonthKey } from '@/lib/dates'
import { useAccounts, useAnalytics, useCards, useMonth, type CardWithInvoices } from '@/lib/queries'
import { isPaidOff } from '@/lib/invoice'
import { capitalize, friendlyDate, plural } from '@/components/plans/logic'
import { BigMoney, Meter, useMoneyText } from '@/components/plans/parts'
import HomeCard from './HomeCard'

const monthName = (month: MonthKey) => monthLabel(month, 'long').split(' ')[0]

function FlowBar({ label, cents, max, color }: { label: string; cents: number; max: number; color: string }) {
  const money = useMoneyText()
  return (
    <li>
      <span className="flow-label"><span>{label}</span><strong>{money(cents)}</strong></span>
      <span className="flow-track" aria-hidden>{cents > 0 && <span style={{ width: `${(cents / max) * 100}%`, background: color }} />}</span>
    </li>
  )
}

export function SummaryBlock({ month }: { month: MonthKey }) {
  const money = useMoneyText()
  const summary = useMonth(month).data?.summary
  if (!summary) return null
  const outflow = summary.expense_cents + summary.card_payments_cents
  const max = Math.max(summary.income_cents, outflow)
  const result = summary.income_cents - outflow
  const empty = max === 0 && summary.card_spending_cents === 0
  const past = month < currentMonthKey()

  return (
    <HomeCard id="resumo" title={`Resumo de ${monthName(month)}`}>
      {empty ? (
        <p className="text-sm text-soft">{past ? 'Nenhum lançamento neste mês.' : 'Nenhum lançamento ainda. Toque no + para anotar o primeiro.'}</p>
      ) : (
        <>
          <BigMoney cents={Math.abs(result)} />
          <p className="card-lead">{result >= 0 ? 'entraram a mais do que saíram das contas' : 'saíram a mais do que entraram nas contas'}</p>
          <ul className="flow">
            <FlowBar label="Entrou nas contas" cents={summary.income_cents} max={max} color="var(--border-light)" />
            <FlowBar label="Saiu das contas" cents={outflow} max={max} color="var(--accent)" />
          </ul>
          <ul className="card-notes">
            {summary.card_payments_cents > 0 && <li>{money(summary.card_payments_cents)} do que saiu foi pagamento de fatura.</li>}
            {summary.card_spending_cents > 0 && <li>No cartão foram {money(summary.card_spending_cents)} em compras, que saem da conta com a fatura.</li>}
            {summary.adjustments_cents !== 0 && <li>Ajustes de saldo: {money(summary.adjustments_cents, { signed: true })}.</li>}
            {summary.incomes_pending_cents > 0 && <li>{past ? 'Ficou sem marcar como recebido' : 'Ainda deve entrar'}: {money(summary.incomes_pending_cents)}.</li>}
          </ul>
        </>
      )}
    </HomeCard>
  )
}

export function BalancesBlock({ month, simple }: { month: MonthKey; simple: boolean }) {
  const href = useMonthHref()
  const money = useMoneyText()
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived)
  const summary = useMonth(month).data?.summary
  const current = currentMonthKey()
  if (month > current || !summary) return null
  if (month < current) {
    return (
      <HomeCard id="saldos" title={`Nas contas no fim de ${monthName(month)}`} href={href('/bancos')} linkLabel="Ver contas">
        <BigMoney cents={summary.closing_balance_cents} />
      </HomeCard>
    )
  }
  if (accounts.length === 0) return null
  const total = accounts.reduce((sum, a) => sum + a.balance_cents, 0)
  return (
    <HomeCard id="saldos" title="Nas suas contas hoje" href={href('/bancos')} linkLabel="Ver contas">
      <BigMoney cents={total} tone={total < 0 ? 'text-negative' : undefined} />
      {(accounts.length > 1 || !simple) && (
        <ul className="rows">
          {accounts.slice(0, simple ? 3 : 5).map((a) => (
            <li key={a.id}>
              <span className="line-icon" aria-hidden>{institutionIcon(a.institution)}</span>
              <span className="row-name">{a.name}</span>
              <span className={`row-value ${a.balance_cents < 0 ? 'text-negative' : ''}`}>{money(a.balance_cents)}</span>
            </li>
          ))}
        </ul>
      )}
    </HomeCard>
  )
}

function CardRow({ card }: { card: CardWithInvoices }) {
  const money = useMoneyText()
  const used = Math.max(0, card.limit_cents - card.available_cents)
  const percent = card.limit_cents > 0 ? (used / card.limit_cents) * 100 : 0
  const open = card.open_invoice
  const unpaid = card.invoices.filter((i) => i.remaining_cents > 0 && (i.status === 'vencida' || i.status === 'fechada')).reverse()
  return (
    <li className="credit-card">
      <p className="credit-card-top"><span className="row-name">{card.name}</span><strong>{money(open?.remaining_cents ?? 0)}</strong></p>
      {open && (
        <p className="card-lead">
          Fatura aberta{isPaidOff(open) ? ', já paga. Fecha' : ' até'} {formatDayMonth(open.closing_on)}, vence {formatDayMonth(open.due_on)}
          {!isPaidOff(open) && open.payments_cents > 0 && `. Já pagou ${money(open.payments_cents)}`}
        </p>
      )}
      {unpaid.map((i) => (
        <p key={i.invoice_month} className={`credit-card-due ${i.status === 'vencida' ? 'text-negative' : 'text-warning'}`}>
          {i.status === 'vencida' ? 'Venceu' : 'Vence'} {friendlyDate(i.due_on)}: falta pagar {money(i.remaining_cents)}
        </p>
      ))}
      <Meter percent={percent} tone={percent >= 100 ? 'negative' : percent >= 80 ? 'warning' : 'accent'} label={`Limite usado do ${card.name}`} />
      <p className="meter-text">{card.available_cents >= 0 ? `Limite livre: ${money(card.available_cents)}` : `Passou ${money(-card.available_cents)} do limite`} de {money(card.limit_cents)}</p>
    </li>
  )
}

export function CardsBlock() {
  const cards = (useCards().data ?? []).filter((c) => !c.archived)
  if (cards.length === 0) return null
  return (
    <HomeCard id="cartoes" title={cards.length === 1 ? 'Cartão de crédito' : 'Cartões de crédito'} href="/bancos#cartoes" linkLabel="Ver faturas">
      <ul className="space-y-5">{cards.slice(0, 3).map((card) => <CardRow key={card.id} card={card} />)}</ul>
      {cards.length > 3 && <p className="card-lead">e mais {plural(cards.length - 3, 'cartão', 'cartões')}</p>}
    </HomeCard>
  )
}

export function CategoriesBlock({ month }: { month: MonthKey }) {
  const href = useMonthHref()
  const money = useMoneyText()
  const categories = useAnalytics(month).data?.byCategory ?? []
  if (categories.length === 0) return null
  const total = categories.reduce((sum, c) => sum + c.cents, 0)
  const top = categories.slice(0, 5)
  return (
    <HomeCard id="categorias" title={`Gastos de ${monthName(month)}`} href={href('/planilha')} linkLabel="Ver gráficos">
      <BigMoney cents={total} />
      <p className="card-lead">contando as compras no cartão</p>
      <ul className="flow">
        {top.map((c) => (
          <li key={c.key}>
            <span className="flow-label">
              <span><span aria-hidden>{CATEGORY_ICONS[c.key as Category]}</span> {capitalize(c.key)}</span><strong>{money(c.cents)}</strong>
            </span>
            <span className="flow-track" aria-hidden><span style={{ width: `${(c.cents / top[0].cents) * 100}%`, background: 'var(--accent)' }} /></span>
          </li>
        ))}
      </ul>
      {categories.length > top.length && <p className="card-lead">e mais {plural(categories.length - top.length, 'categoria', 'categorias')}</p>}
    </HomeCard>
  )
}
