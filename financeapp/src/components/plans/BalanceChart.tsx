import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { monthLabel, type MonthKey } from '@/lib/dates'
import { useSettings, type PurchaseResult } from '@/lib/queries'
import { axisText } from './logic'
import { useMoneyText } from './parts'

type Row = PurchaseResult['months'][number]

function BalanceTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: Row }> }) {
  const money = useMoneyText()
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return (
    <div className="chart-tip">
      <p>{monthLabel(row.month, 'long')}</p>
      <p><i className="key key-muted" />Sem a compra <strong>{money(row.lowest_cents)}</strong></p>
      <p><i className="key key-accent" />Com a compra <strong>{money(row.lowest_after_cents)}</strong></p>
    </div>
  )
}

const tick = (month: MonthKey) => (month.endsWith('-01') ? `${monthLabel(month, 'short')} ${month.slice(2, 4)}` : monthLabel(month, 'short'))

/** O menor saldo de cada mês, com e sem a compra: é ele que decide se cabe, não o do fim do mês. */
export default function BalanceChart({ months }: { months: Row[] }) {
  const money = useMoneyText()
  const hidden = useSettings().data?.hide_values ?? false
  const negative = months.some((m) => m.lowest_after_cents < 0 || m.lowest_cents < 0)
  return (
    <section className="glass rounded-2xl p-5" aria-labelledby="mes-a-mes">
      <h3 id="mes-a-mes" className="card-title">Quanto sobra no dia mais apertado de cada mês (R$)</h3>
      <ul className="legend">
        <li><i className="key key-muted" />Sem a compra</li>
        <li><i className="key key-accent" />Com a compra</li>
      </ul>
      <div aria-hidden>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={months} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="month" tickFormatter={tick} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} minTickGap={18} />
            {/* Com os valores escondidos, o eixo também não pode contar quanto é. */}
            <YAxis tickFormatter={(v: number) => (hidden ? '•••' : axisText(v))} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} width={52} tickCount={4} />
            {negative && <ReferenceLine y={0} stroke="var(--negative)" strokeWidth={1.5} strokeDasharray="6 4" />}
            <Tooltip content={<BalanceTooltip />} cursor={{ stroke: 'var(--border-light)' }} />
            <Line type="linear" dataKey="lowest_cents" stroke="var(--border-light)" strokeWidth={3} dot={false} isAnimationActive={false} />
            <Line type="linear" dataKey="lowest_after_cents" stroke="var(--accent)" strokeWidth={2.5} dot={false} activeDot={{ r: 5, stroke: 'var(--bg-card)', strokeWidth: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {negative && <p className="card-lead">A linha tracejada é o zero: abaixo dela, falta dinheiro.</p>}
      <details className="disclosure">
        <summary>Ver em tabela</summary>
        <table className="month-table">
          <thead><tr><th scope="col">Mês</th><th scope="col">Sem a compra</th><th scope="col">Com a compra</th></tr></thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <th scope="row">{monthLabel(m.month, 'short')} {m.month.slice(2, 4)}</th>
                <td>{money(m.lowest_cents)}</td>
                <td className={m.lowest_after_cents < 0 ? 'text-negative' : undefined}>{money(m.lowest_after_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}
