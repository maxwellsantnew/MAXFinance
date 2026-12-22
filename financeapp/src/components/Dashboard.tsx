import Link from 'next/link'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { AlertCircle, Calendar, CreditCard, Landmark, Plus, TrendingDown, TrendingUp } from 'lucide-react'
import { useMonthHref, useSelectedMonth } from '@/hooks/useSelectedMonth'
import { CATEGORY_COLORS, CATEGORY_ICONS, type Category } from '@/lib/categories'
import { currentMonthKey, formatDayMonth, formatLongDate, monthLabel, todayLocal } from '@/lib/dates'
import { formatBRL } from '@/lib/money'
import { useAccounts, useAnalytics, useCards, useMonth, useSession } from '@/lib/queries'
import { billDisplayStatus } from '@/lib/recurrence'
import { useUI } from '@/lib/store'
import TransactionForm from './transactions/TransactionForm'

function Row({ label, value, tone, strong }: { label: string; value: string; tone?: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className="text-sm min-w-0" style={{ color: strong ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{label}</span>
      <span className={`text-sm whitespace-nowrap flex-shrink-0 ${strong ? 'font-bold' : 'font-semibold'} ${tone ?? ''}`}>{value}</span>
    </div>
  )
}

export default function Dashboard() {
  const [month] = useSelectedMonth()
  const href = useMonthHref()
  const today = todayLocal()
  const isCurrent = month === currentMonthKey()
  const session = useSession()
  const overview = useMonth(month)
  const accounts = useAccounts()
  const cards = useCards()
  const analytics = useAnalytics(month)
  const openNew = useUI((s) => s.setNewTransactionOpen)
  const newOpen = useUI((s) => s.newTransactionOpen)

  const s = overview.data?.summary
  const name = session.data?.profile?.display_name?.split(' ')[0]
  const outflow = s ? s.expense_cents + s.card_payments_cents : 0
  const spentPct = s && s.income_cents > 0 ? Math.min(100, (outflow / s.income_cents) * 100) : 0
  const totalBalance = (accounts.data ?? []).reduce((a, acc) => a + acc.balance_cents, 0)
  const todaySpent = isCurrent ? analytics.data?.byDay.find((d) => d.key === today)?.cents ?? 0 : 0
  const categories = analytics.data?.byCategory ?? []
  const pendingBills = (overview.data?.bills ?? []).filter((b) => b.status === 'pending')
  const overdue = overview.data?.overdue ?? []
  const noAccounts = accounts.isSuccess && accounts.data.length === 0

  return (
    <div className="page">
      <section className="animate-slide-up">
        <p className="text-sm capitalize" style={{ color: 'var(--text-muted)' }}>{formatLongDate(today)}</p>
        <h1 className="text-2xl font-bold mt-1" style={{ fontFamily: 'var(--font-display)' }}>
          Olá{name ? `, ${name}` : ''}! <span aria-hidden>👋</span>
        </h1>
        <p className="text-sm mt-0.5" style={{ color: 'var(--text-secondary)' }}>{monthLabel(month)}</p>
      </section>

      {noAccounts && (
        <section className="glass rounded-2xl p-5 text-center space-y-3">
          <div className="text-4xl" aria-hidden>🌱</div>
          <h2 className="font-bold text-lg" style={{ fontFamily: 'var(--font-display)' }}>Comece cadastrando uma conta</h2>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Cadastre seu banco ou sua carteira com o saldo de hoje. Depois, cada gasto e entrada atualiza o saldo sozinho.
          </p>
          <Link href="/bancos" className="btn-primary inline-block">Cadastrar conta</Link>
        </section>
      )}

      <div className="dash-grid">
        <section className="glass rounded-2xl p-5 relative overflow-hidden" aria-labelledby="resumo-titulo">
          <h2 id="resumo-titulo" className="section-title mb-3">Resumo do mês</h2>
          {s ? (
            <>
              <Row label="Saldo inicial" value={formatBRL(s.opening_balance_cents)} />
              <Row label="Entradas" value={`+${formatBRL(s.income_cents)}`} tone="text-green-400" />
              <Row label="Saídas" value={`-${formatBRL(outflow)}`} tone="text-red-400" />
              {s.card_payments_cents > 0 && (
                <p className="text-xs -mt-1 mb-1" style={{ color: 'var(--text-muted)' }}>
                  inclui {formatBRL(s.card_payments_cents)} em pagamento de fatura
                </p>
              )}
              {s.adjustments_cents !== 0 && <Row label="Ajustes de saldo" value={formatBRL(s.adjustments_cents, { signed: true })} />}
              <div className="my-2" style={{ borderTop: '1px solid var(--border)' }} />
              <Row
                label={isCurrent || month > currentMonthKey() ? 'Saldo final (previsto com lançamentos)' : 'Saldo final'}
                value={formatBRL(s.closing_balance_cents)}
                tone={s.closing_balance_cents >= 0 ? 'text-green-400' : 'text-red-400'}
                strong
              />
              <div className="mt-3 progress-bar" role="progressbar" aria-label="Quanto das entradas já saiu" aria-valuenow={Math.round(spentPct)} aria-valuemin={0} aria-valuemax={100}>
                <div className="progress-fill" style={{ width: `${spentPct}%`, background: spentPct > 80 ? 'linear-gradient(90deg, #f59e0b, #ef4444)' : 'linear-gradient(90deg, #3b82f6, #10b981)' }} />
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4">
                <div className="rounded-xl p-3" style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.15)' }}>
                  <div className="flex items-center gap-1.5 mb-1"><TrendingUp size={13} className="text-green-400" aria-hidden /><span className="text-xs" style={{ color: 'var(--text-muted)' }}>A receber</span></div>
                  <p className="font-semibold text-green-400 text-sm">{formatBRL(s.incomes_pending_cents)}</p>
                </div>
                <div className="rounded-xl p-3" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.15)' }}>
                  <div className="flex items-center gap-1.5 mb-1"><TrendingDown size={13} className="text-red-400" aria-hidden /><span className="text-xs" style={{ color: 'var(--text-muted)' }}>A pagar</span></div>
                  <p className="font-semibold text-red-400 text-sm">{formatBRL(s.bills_pending_cents)}</p>
                </div>
              </div>
            </>
          ) : (
            <div className="shimmer rounded-xl h-40" aria-label="Carregando" />
          )}
        </section>

        <div className="space-y-4">
          {todaySpent > 0 && (
            <section className="rounded-2xl p-4 flex items-center gap-3" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)' }}>
              <div className="text-2xl" aria-hidden>📊</div>
              <div>
                <p className="text-sm font-semibold" style={{ color: '#fbbf24' }}>Gasto hoje</p>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Você gastou <span className="font-bold text-yellow-400">{formatBRL(todaySpent)}</span> hoje.
                </p>
              </div>
            </section>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Link href={href('/bancos')} className="glass rounded-2xl p-4 block">
              <div className="flex items-center gap-2 mb-2"><Landmark size={14} style={{ color: 'var(--accent)' }} aria-hidden /><span className="text-xs" style={{ color: 'var(--text-muted)' }}>Saldo hoje</span></div>
              <p className="font-bold text-lg" style={{ fontFamily: 'var(--font-display)' }}>{formatBRL(totalBalance)}</p>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>{accounts.data?.filter((a) => !a.archived).length ?? 0} conta(s)</p>
            </Link>
            <Link href={href('/contas')} className="glass rounded-2xl p-4 block">
              <div className="flex items-center gap-2 mb-2"><Calendar size={14} style={{ color: '#f59e0b' }} aria-hidden /><span className="text-xs" style={{ color: 'var(--text-muted)' }}>Contas do mês</span></div>
              <p className="font-bold text-lg" style={{ fontFamily: 'var(--font-display)', color: pendingBills.length ? '#fbbf24' : undefined }}>{pendingBills.length} pendente(s)</p>
              <p className="text-xs mt-1" style={{ color: overdue.length ? '#f87171' : 'var(--text-muted)' }}>{overdue.length} atrasada(s)</p>
            </Link>
          </div>

          {(cards.data ?? []).filter((c) => !c.archived).length > 0 && (
            <section className="space-y-3" aria-labelledby="cartoes-titulo">
              <h2 id="cartoes-titulo" className="section-title">Cartões de crédito</h2>
              {cards.data!.filter((c) => !c.archived).map((card) => {
                const used = card.limit_cents - card.available_cents
                const pct = card.limit_cents > 0 ? Math.min(100, (used / card.limit_cents) * 100) : 0
                return (
                  <Link key={card.id} href={href('/bancos')} className="glass rounded-2xl p-4 block">
                    <div className="flex items-center justify-between mb-2">
                      <span className="flex items-center gap-2 font-semibold text-sm"><CreditCard size={16} style={{ color: 'var(--accent)' }} aria-hidden />{card.name}</span>
                      {card.open_invoice && <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Fatura aberta: {formatBRL(card.open_invoice.total_cents)}</span>}
                    </div>
                    <div className="progress-bar"><div className="progress-fill" style={{ width: `${pct}%`, background: pct > 80 ? 'linear-gradient(90deg, #f59e0b, #ef4444)' : 'linear-gradient(90deg, #3b82f6, #10b981)' }} /></div>
                    <p className="text-xs mt-1.5 text-right" style={{ color: 'var(--text-muted)' }}>Disponível: {formatBRL(card.available_cents)} de {formatBRL(card.limit_cents)}</p>
                  </Link>
                )
              })}
            </section>
          )}
        </div>

        {categories.length > 0 && (
          <section className="glass rounded-2xl p-5" aria-labelledby="cat-titulo">
            <h2 id="cat-titulo" className="section-title mb-4">Gastos por categoria</h2>
            <div className="flex items-center gap-4">
              <div aria-hidden>
                <ResponsiveContainer width={120} height={120}>
                  <PieChart>
                    <Pie data={categories} cx="50%" cy="50%" innerRadius={30} outerRadius={55} dataKey="cents" nameKey="key" strokeWidth={0} isAnimationActive={false}>
                      {categories.map((c) => <Cell key={c.key} fill={CATEGORY_COLORS[c.key as Category] ?? '#94a3b8'} />)}
                    </Pie>
                    <Tooltip formatter={(v: number) => formatBRL(v)} contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="flex-1 space-y-2 min-w-0">
                {categories.slice(0, 5).map((c) => (
                  <li key={c.key} className="flex items-center justify-between gap-2">
                    <span className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                      <span aria-hidden>{CATEGORY_ICONS[c.key as Category]}</span> {c.key}
                    </span>
                    <span className="text-xs font-semibold flex-shrink-0">{formatBRL(c.cents)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {(overdue.length > 0 || pendingBills.length > 0) && (
          <section className="space-y-2" aria-labelledby="pendentes-titulo">
            <h2 id="pendentes-titulo" className="section-title flex items-center gap-2"><AlertCircle size={14} className="text-yellow-400" aria-hidden />Contas a pagar</h2>
            {[...overdue.filter((o) => o.month !== month), ...pendingBills].slice(0, 5).map((bill) => {
              const status = billDisplayStatus(bill, today)
              const late = status === 'atrasada'
              return (
                <Link key={bill.id} href={href('/contas')} className="glass rounded-xl p-3 flex justify-between items-center">
                  <span>
                    <span className="block text-sm font-medium">{bill.bill.name}</span>
                    <span className="block text-xs" style={{ color: late ? '#f87171' : 'var(--text-muted)' }}>
                      {late ? 'Atrasada · venceu' : 'Vence'} {formatDayMonth(bill.due_on)}
                    </span>
                  </span>
                  <span className="font-bold" style={{ color: late ? '#f87171' : '#fbbf24' }}>{formatBRL(bill.amount_cents)}</span>
                </Link>
              )
            })}
          </section>
        )}
      </div>

      <button type="button" className="fab" onClick={() => openNew(true)} aria-label="Novo lançamento">
        <Plus size={22} aria-hidden />
      </button>
      <TransactionForm open={newOpen} onClose={() => openNew(false)} month={month} />
    </div>
  )
}
