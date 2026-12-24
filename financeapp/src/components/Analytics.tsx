import Link from 'next/link'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BarChart3 } from 'lucide-react'
import { useMonthHref, useSelectedMonth } from '@/hooks/useSelectedMonth'
import { CATEGORY_ICONS, PAYMENT_METHOD_LABELS, type Category, type PaymentMethod } from '@/lib/categories'
import { dateInMonth, daysInMonth, formatLongDate, monthLabel, type MonthKey } from '@/lib/dates'
import { useAnalytics, useSettings } from '@/lib/queries'
import { axisText, capitalize } from './plans/logic'
import { BigMoney, EmptyState, useMoneyText } from './plans/parts'

const TICK = { fontSize: 11, fill: 'var(--text-muted)' }
const CURSOR = { fill: 'var(--bg-card2)' }

interface TipProps<T> { active?: boolean; payload?: Array<{ payload: T }> }
interface TrendRow { month: MonthKey; income_cents: number; expense_cents: number }
interface DayRow { day: number; date: string; cents: number }

function TrendTip({ active, payload }: TipProps<TrendRow>) {
  const money = useMoneyText()
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return (
    <div className="chart-tip">
      <p>{monthLabel(row.month, 'long')}</p>
      <p><i className="key-dot key-muted" />Entradas <strong>{money(row.income_cents)}</strong></p>
      <p><i className="key-dot key-accent" />Gastos <strong>{money(row.expense_cents)}</strong></p>
    </div>
  )
}

function DayTip({ active, payload }: TipProps<DayRow>) {
  const money = useMoneyText()
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return <div className="chart-tip"><p>{formatLongDate(row.date)}</p><p><strong className="ml-0 pl-0">{money(row.cents)}</strong></p></div>
}

/** Lista com barras: rótulo, valor e porcentagem sempre em texto, a barra só ajuda a comparar. */
function ShareList({ items }: { items: Array<{ key: string; label: string; icon?: string; cents: number }> }) {
  const money = useMoneyText()
  const total = items.reduce((sum, i) => sum + i.cents, 0)
  const max = Math.max(...items.map((i) => i.cents), 1)
  return (
    <ul className="flow">
      {items.map((i) => (
        <li key={i.key}>
          <span className="flow-label">
            <span>{i.icon && <span aria-hidden>{i.icon} </span>}{i.label}</span>
            <span className="whitespace-nowrap"><strong>{money(i.cents)}</strong> <span className="share">{total > 0 ? Math.round((i.cents / total) * 100) : 0}%</span></span>
          </span>
          <span className="flow-track" aria-hidden><span style={{ width: `${(i.cents / max) * 100}%`, background: 'var(--accent)' }} /></span>
        </li>
      ))}
    </ul>
  )
}

export default function Analytics() {
  const [month] = useSelectedMonth()
  const href = useMonthHref()
  const money = useMoneyText()
  const hidden = useSettings().data?.hide_values ?? false
  const { data } = useAnalytics(month)
  if (!data) return <div className="page"><div className="shimmer rounded-2xl h-48" aria-label="Carregando" /></div>

  const total = data.byCategory.reduce((sum, c) => sum + c.cents, 0)
  const byDay = new Map(data.byDay.map((d) => [d.key, d.cents]))
  const days: DayRow[] = Array.from({ length: daysInMonth(month) }, (_, i) => {
    const date = dateInMonth(month, i + 1)
    return { day: i + 1, date, cents: byDay.get(date) ?? 0 }
  })
  const topDay = data.byDay.reduce<{ key: string; cents: number } | null>((top, d) => (!top || d.cents > top.cents ? d : top), null)
  const empty = total === 0 && data.trend.every((t) => t.income_cents === 0 && t.expense_cents === 0)
  // Com os valores escondidos, os eixos também não podem contar quanto é.
  const axis = { tickFormatter: hidden ? () => '•••' : axisText, width: 46, tick: TICK, axisLine: false, tickLine: false, tickCount: 4 }

  return (
    <div className="page sheet">
      <header>
        <h1>Planilha</h1>
        <p>Para onde foi o seu dinheiro em {monthLabel(month, 'long')}.</p>
      </header>

      {empty ? (
        <EmptyState icon={<BarChart3 size={26} />} title="Ainda não há o que mostrar"
          action={<Link href={href('/gastos')} className="btn-primary btn-link">Ir para Gastos</Link>}>
          Registre gastos e entradas e os gráficos aparecem aqui.
        </EmptyState>
      ) : (
        <div className="dash-grid">
          <section className="glass rounded-2xl p-5" aria-labelledby="seis-meses">
            <h2 id="seis-meses" className="card-title">Entradas e gastos em 6 meses</h2>
            <ul className="legend">
              <li><i className="key-dot key-muted" />Entradas nas contas</li>
              <li><i className="key-dot key-accent" />Gastos, pela data da compra</li>
            </ul>
            <div aria-hidden>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={data.trend} barGap={2} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="month" tickFormatter={(m: MonthKey) => monthLabel(m, 'short')} tick={TICK} axisLine={false} tickLine={false} />
                  <YAxis {...axis} />
                  <Tooltip content={<TrendTip />} cursor={CURSOR} />
                  <Bar dataKey="income_cents" maxBarSize={20} radius={[4, 4, 0, 0]} fill="var(--border-light)" isAnimationActive={false} />
                  <Bar dataKey="expense_cents" maxBarSize={20} radius={[4, 4, 0, 0]} fill="var(--accent)" isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <details className="disclosure">
              <summary>Ver em tabela</summary>
              <table className="month-table">
                <thead><tr><th scope="col">Mês</th><th scope="col">Entradas</th><th scope="col">Gastos</th></tr></thead>
                <tbody>
                  {data.trend.map((t) => (
                    <tr key={t.month}><th scope="row">{monthLabel(t.month, 'short')} {t.month.slice(2, 4)}</th><td>{money(t.income_cents)}</td><td>{money(t.expense_cents)}</td></tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>

          {total > 0 && (
            <section className="glass rounded-2xl p-5" aria-labelledby="categorias">
              <h2 id="categorias" className="card-title mb-2">Gastos por categoria</h2>
              <BigMoney cents={total} />
              <p className="card-lead">no mês, contando as compras no cartão</p>
              <ShareList items={data.byCategory.map((c) => ({ key: c.key, label: capitalize(c.key), icon: CATEGORY_ICONS[c.key as Category], cents: c.cents }))} />
            </section>
          )}

          {topDay && (
            <section className="glass rounded-2xl p-5" aria-labelledby="diario">
              <h2 id="diario" className="card-title">Gastos por dia</h2>
              <p className="card-lead mb-3">O dia com mais gastos foi {formatLongDate(topDay.key)}: {money(topDay.cents)}.</p>
              <div aria-hidden>
                <ResponsiveContainer width="100%" height={170}>
                  <BarChart data={days} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="day" ticks={[1, 5, 10, 15, 20, 25, 30].filter((d) => d <= days.length)} tick={TICK} axisLine={false} tickLine={false} interval={0} />
                    <YAxis {...axis} />
                    <Tooltip content={<DayTip />} cursor={CURSOR} />
                    <Bar dataKey="cents" maxBarSize={14} radius={[3, 3, 0, 0]} fill="var(--accent)" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {data.byPaymentMethod.length > 0 && (
            <section className="glass rounded-2xl p-5" aria-labelledby="formas">
              <h2 id="formas" className="card-title">Como você pagou</h2>
              <ShareList items={data.byPaymentMethod.map((m) => ({ key: m.key, label: PAYMENT_METHOD_LABELS[m.key as PaymentMethod] ?? 'Sem forma informada', cents: m.cents }))} />
            </section>
          )}
        </div>
      )}
    </div>
  )
}
