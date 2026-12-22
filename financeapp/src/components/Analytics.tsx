import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { useSelectedMonth } from '@/hooks/useSelectedMonth'
import { CATEGORY_COLORS, CATEGORY_ICONS, PAYMENT_METHOD_COLORS, PAYMENT_METHOD_LABELS, type Category, type PaymentMethod } from '@/lib/categories'
import { dayOfMonth, monthLabel } from '@/lib/dates'
import { formatBRL, formatBRLCompact } from '@/lib/money'
import { useAnalytics } from '@/lib/queries'

const tooltipStyle = { background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12 }
const axisTick = { fontSize: 11, fill: 'var(--text-secondary)' }

function TrendTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div style={{ ...tooltipStyle, padding: '10px 14px' }}>
      <p style={{ color: 'var(--text-secondary)', marginBottom: 4 }}>{label}</p>
      {payload.map((p) => <p key={p.name} style={{ color: p.color, fontWeight: 600 }}>{p.name}: {formatBRL(p.value)}</p>)}
    </div>
  )
}

export default function Analytics() {
  const [month] = useSelectedMonth()
  const { data, isLoading, isError } = useAnalytics(month)

  const trend = (data?.trend ?? []).map((t) => ({ month: monthLabel(t.month, 'short'), receitas: t.income_cents, gastos: t.expense_cents }))
  const total = (data?.byCategory ?? []).reduce((a, c) => a + c.cents, 0)
  const categories = (data?.byCategory ?? []).map((c) => ({ ...c, pct: total > 0 ? (c.cents / total) * 100 : 0 }))
  const daily = (data?.byDay ?? []).map((d) => ({ day: `${dayOfMonth(d.key)}`, value: d.cents }))
  const methods = data?.byPaymentMethod ?? []
  const methodsTotal = methods.reduce((a, m) => a + m.cents, 0)
  const empty = data && total === 0 && trend.every((t) => t.receitas === 0 && t.gastos === 0)

  return (
    <div className="page">
      <div>
        <h1 className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>Planilha visual</h1>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>Onde seu dinheiro foi em {monthLabel(month, 'long')}</p>
      </div>

      {isLoading && <div className="shimmer rounded-2xl h-48" aria-label="Carregando" />}
      {isError && <p role="alert" className="text-sm text-red-400">Não foi possível carregar os gráficos.</p>}

      {empty && (
        <div className="text-center py-16">
          <div className="text-5xl mb-3" aria-hidden>📊</div>
          <p className="font-semibold text-lg" style={{ fontFamily: 'var(--font-display)' }}>Sem dados ainda</p>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Registre lançamentos para ver seus gráficos aqui.</p>
        </div>
      )}

      {data && !empty && (
        <div className="dash-grid">
          <section className="glass rounded-2xl p-4" aria-labelledby="tendencia">
            <h2 id="tendencia" className="text-sm font-bold mb-1" style={{ fontFamily: 'var(--font-display)', color: 'var(--text-secondary)' }}>📈 Últimos 6 meses</h2>
            <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>Entradas nas contas e gastos pela data da compra</p>
            <ResponsiveContainer width="100%" height={190}>
              <AreaChart data={trend}>
                <defs>
                  <linearGradient id="g-income" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#10b981" stopOpacity={0.3} /><stop offset="95%" stopColor="#10b981" stopOpacity={0} /></linearGradient>
                  <linearGradient id="g-expense" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} /><stop offset="95%" stopColor="#ef4444" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={formatBRLCompact} width={72} />
                <Tooltip content={<TrendTooltip />} />
                <Legend formatter={(v) => <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{v}</span>} />
                <Area type="monotone" dataKey="receitas" name="Entradas" stroke="#10b981" strokeWidth={2} fill="url(#g-income)" />
                <Area type="monotone" dataKey="gastos" name="Gastos" stroke="#ef4444" strokeWidth={2} fill="url(#g-expense)" />
              </AreaChart>
            </ResponsiveContainer>
          </section>

          {categories.length > 0 && (
            <section className="glass rounded-2xl p-4" aria-labelledby="categorias">
              <h2 id="categorias" className="text-sm font-bold mb-4" style={{ fontFamily: 'var(--font-display)', color: 'var(--text-secondary)' }}>🗂️ Gastos por categoria</h2>
              <div className="flex justify-center mb-4" aria-hidden>
                <ResponsiveContainer width={180} height={180}>
                  <PieChart>
                    <Pie data={categories} cx="50%" cy="50%" innerRadius={45} outerRadius={80} dataKey="cents" nameKey="key" paddingAngle={2} strokeWidth={0} isAnimationActive={false}>
                      {categories.map((c) => <Cell key={c.key} fill={CATEGORY_COLORS[c.key as Category] ?? '#94a3b8'} />)}
                    </Pie>
                    <Tooltip formatter={(v: number) => formatBRL(v)} contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2">
                {categories.map((c) => (
                  <li key={c.key} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm"><span aria-hidden>{CATEGORY_ICONS[c.key as Category]}</span> {c.key}</span>
                      <span className="flex items-center gap-3">
                        <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>{c.pct.toFixed(1).replace('.', ',')}%</span>
                        <span className="text-sm font-semibold">{formatBRL(c.cents)}</span>
                      </span>
                    </div>
                    <div className="progress-bar"><div className="progress-fill" style={{ width: `${c.pct}%`, background: CATEGORY_COLORS[c.key as Category] }} /></div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 pt-3 flex justify-between" style={{ borderTop: '1px solid var(--border)' }}>
                <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>Total gasto no mês</span>
                <span className="font-bold text-red-400">{formatBRL(total)}</span>
              </div>
            </section>
          )}

          {daily.length > 0 && (
            <section className="glass rounded-2xl p-4" aria-labelledby="diario">
              <h2 id="diario" className="text-sm font-bold mb-4" style={{ fontFamily: 'var(--font-display)', color: 'var(--text-secondary)' }}>📅 Gastos por dia</h2>
              <ResponsiveContainer width="100%" height={160}>
                <BarChart data={daily} barCategoryGap="30%">
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="day" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={formatBRLCompact} width={72} />
                  <Tooltip formatter={(v: number) => formatBRL(v)} labelFormatter={(l) => `Dia ${l}`} contentStyle={tooltipStyle} />
                  <Bar dataKey="value" name="Gasto" radius={[6, 6, 0, 0]} fill="#3b82f6" />
                </BarChart>
              </ResponsiveContainer>
            </section>
          )}

          {methods.length > 0 && (
            <section className="glass rounded-2xl p-4" aria-labelledby="formas">
              <h2 id="formas" className="text-sm font-bold mb-4" style={{ fontFamily: 'var(--font-display)', color: 'var(--text-secondary)' }}>💳 Forma de pagamento</h2>
              <ul className="grid grid-cols-2 gap-2">
                {methods.map((m) => {
                  const color = PAYMENT_METHOD_COLORS[m.key as PaymentMethod] ?? '#94a3b8'
                  return (
                    <li key={m.key} className="rounded-xl p-3" style={{ background: color + '15', border: `1px solid ${color}33` }}>
                      <p className="text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>{PAYMENT_METHOD_LABELS[m.key as PaymentMethod] ?? 'Outros'}</p>
                      <p className="font-bold text-sm" style={{ color }}>{formatBRL(m.cents)}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>{methodsTotal > 0 ? Math.round((m.cents / methodsTotal) * 100) : 0}%</p>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          <section className="glass rounded-2xl p-4" aria-labelledby="comparativo">
            <h2 id="comparativo" className="text-sm font-bold mb-4" style={{ fontFamily: 'var(--font-display)', color: 'var(--text-secondary)' }}>📊 Comparativo mensal</h2>
            <ResponsiveContainer width="100%" height={170}>
              <BarChart data={trend} barCategoryGap="25%">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} tickFormatter={formatBRLCompact} width={72} />
                <Tooltip content={<TrendTooltip />} />
                <Legend formatter={(v) => <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{v}</span>} />
                <Bar dataKey="receitas" name="Entradas" radius={[4, 4, 0, 0]} fill="#10b981" />
                <Bar dataKey="gastos" name="Gastos" radius={[4, 4, 0, 0]} fill="#ef4444" />
              </BarChart>
            </ResponsiveContainer>
          </section>
        </div>
      )}
    </div>
  )
}
