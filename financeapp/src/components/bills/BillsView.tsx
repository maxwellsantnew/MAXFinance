import { useState } from 'react'
import { Check, PencilLine, Plus, RotateCcw, SkipForward } from 'lucide-react'
import { useSelectedMonth } from '@/hooks/useSelectedMonth'
import { errorMessage } from '@/lib/api/client'
import { CATEGORY_COLORS, CATEGORY_ICONS } from '@/lib/categories'
import { formatDateBR, formatDayMonth, monthLabel, todayLocal } from '@/lib/dates'
import { formatBRL } from '@/lib/money'
import { useBillAction, useIncomeAction, useMonth, useRecurringBills, useRecurringIncomes } from '@/lib/queries'
import { billDisplayStatus, type BillDisplayStatus } from '@/lib/recurrence'
import { useUI } from '@/lib/store'
import type { BillOccurrence, IncomeOccurrence, RecurringBill, RecurringIncome } from '@/lib/types'
import RecurringForm from './RecurringForm'
import SettleDialog, { type SettleTarget } from './SettleDialog'

const STATUS_TEXT: Record<BillDisplayStatus, { label: string; color: string }> = {
  atrasada: { label: '🔴 Atrasada · venceu', color: '#f87171' },
  vence_hoje: { label: '🟠 Vence hoje', color: '#fb923c' },
  vence_em_breve: { label: '🟡 Vence em breve ·', color: '#fbbf24' },
  pendente: { label: '🟢 Vence', color: 'var(--text-muted)' },
  paga: { label: 'Paga', color: '#34d399' },
  pulada: { label: 'Pulada este mês', color: 'var(--text-muted)' },
}

export default function BillsView() {
  const [month] = useSelectedMonth()
  const today = todayLocal()
  const overview = useMonth(month)
  const recurringBills = useRecurringBills()
  const recurringIncomes = useRecurringIncomes()
  const billAction = useBillAction(month)
  const incomeAction = useIncomeAction(month)
  const toast = useUI((s) => s.toast)

  const [settle, setSettle] = useState<SettleTarget | null>(null)
  const [formKind, setFormKind] = useState<'bill' | 'income' | null>(null)
  const [editingBill, setEditingBill] = useState<RecurringBill | null>(null)
  const [editingIncome, setEditingIncome] = useState<RecurringIncome | null>(null)

  const bills = overview.data?.bills ?? []
  const incomes = overview.data?.incomes ?? []
  const olderOverdue = (overview.data?.overdue ?? []).filter((o) => o.month < month)
  const pending = bills.filter((b) => b.status === 'pending')
  const paid = bills.filter((b) => b.status === 'paid')
  const skipped = bills.filter((b) => b.status === 'skipped')
  const total = bills.filter((b) => b.status !== 'skipped').reduce((a, b) => a + b.amount_cents, 0)
  const totalPaid = paid.reduce((a, b) => a + b.amount_cents, 0)

  const run = async (fn: () => Promise<unknown>, message?: string) => {
    try {
      await fn()
      if (message) toast(message)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const openPay = (b: BillOccurrence) =>
    setSettle({ kind: 'bill', id: b.id, name: b.bill.name, amount_cents: b.amount_cents, date: b.due_on, default_account_id: b.bill.account_id })
  const openReceive = (i: IncomeOccurrence) =>
    setSettle({ kind: 'income', id: i.id, name: i.income.name, amount_cents: i.amount_cents, date: i.expected_on, default_account_id: i.income.account_id })

  const editBill = (b: BillOccurrence) => {
    const rec = recurringBills.data?.find((r) => r.id === b.recurring_bill_id)
    if (rec) setEditingBill(rec)
  }

  const billRow = (b: BillOccurrence) => {
    const status = billDisplayStatus(b, today)
    const info = STATUS_TEXT[status]
    return (
      <li key={b.id} className="glass rounded-xl p-3 flex items-center gap-3">
        <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: CATEGORY_COLORS[b.bill.category] + '22' }} aria-hidden>
          {CATEGORY_ICONS[b.bill.category]}
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block text-sm font-medium truncate ${b.status === 'paid' ? 'line-through opacity-70' : ''}`}>{b.bill.name}</span>
          <span className="block font-bold text-sm whitespace-nowrap" style={{ color: status === 'atrasada' ? '#f87171' : undefined }}>{formatBRL(b.amount_cents)}</span>
          <span className="block text-xs" style={{ color: info.color }}>
            {info.label} {status !== 'paga' && status !== 'pulada' && status !== 'vence_hoje' ? formatDayMonth(b.due_on) : ''}
            {b.month !== month ? ` (${monthLabel(b.month, 'short')})` : ''}
          </span>
        </span>
        <span className="flex gap-1 flex-shrink-0">
          {b.status === 'pending' && (
            <>
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => openPay(b)} aria-label={`Pagar ${b.bill.name}`}>
                <Check size={14} aria-hidden />
              </button>
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => run(() => billAction.mutateAsync({ id: b.id, action: 'skip' }), 'Pulada neste mês.')} aria-label={`Pular ${b.bill.name} neste mês`}>
                <SkipForward size={14} aria-hidden />
              </button>
            </>
          )}
          {b.status === 'paid' && (
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => run(() => billAction.mutateAsync({ id: b.id, action: 'unpay' }), 'Pagamento desfeito.')} aria-label={`Desfazer pagamento de ${b.bill.name}`}>
              <RotateCcw size={14} aria-hidden />
            </button>
          )}
          {b.status === 'skipped' && (
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => run(() => billAction.mutateAsync({ id: b.id, action: 'unskip' }))} aria-label={`Voltar ${b.bill.name} para pendente`}>
              <RotateCcw size={14} aria-hidden />
            </button>
          )}
          <button type="button" className="icon-btn icon-btn-sm" onClick={() => editBill(b)} aria-label={`Editar ${b.bill.name}`}>
            <PencilLine size={14} aria-hidden />
          </button>
        </span>
      </li>
    )
  }

  return (
    <div className="page">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>Contas do mês</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>Contas e rendas fixas se repetem todo mês</p>
        </div>
        <button type="button" className="btn-primary flex items-center gap-1.5 py-2 px-4 whitespace-nowrap flex-shrink-0" onClick={() => setFormKind('bill')}>
          <Plus size={16} aria-hidden /> Conta fixa
        </button>
      </div>

      <section className="glass rounded-2xl p-4" aria-label="Resumo das contas">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div><p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Total</p><p className="font-bold text-sm sm:text-base whitespace-nowrap">{formatBRL(total)}</p></div>
          <div><p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Pendente</p><p className="font-bold text-sm sm:text-base whitespace-nowrap text-yellow-400">{formatBRL(total - totalPaid)}</p></div>
          <div><p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Pago</p><p className="font-bold text-sm sm:text-base whitespace-nowrap text-green-400">{formatBRL(totalPaid)}</p></div>
        </div>
        {total > 0 && <div className="mt-3 progress-bar"><div className="progress-fill" style={{ width: `${(totalPaid / total) * 100}%`, background: 'linear-gradient(90deg, #3b82f6, #10b981)' }} /></div>}
      </section>

      {overview.isLoading && <div className="shimmer rounded-xl h-16" aria-label="Carregando" />}

      {olderOverdue.length > 0 && (
        <section className="space-y-2" aria-labelledby="atrasadas">
          <h2 id="atrasadas" className="section-title" style={{ color: '#f87171' }}>Atrasadas de meses anteriores</h2>
          <ul className="space-y-2">{olderOverdue.map(billRow)}</ul>
        </section>
      )}

      {pending.length > 0 && (
        <section className="space-y-2" aria-labelledby="pendentes">
          <h2 id="pendentes" className="section-title">⏳ Pendentes</h2>
          <ul className="space-y-2">{pending.map(billRow)}</ul>
        </section>
      )}
      {paid.length > 0 && (
        <section className="space-y-2" aria-labelledby="pagas">
          <h2 id="pagas" className="section-title">✅ Pagas</h2>
          <ul className="space-y-2">{paid.map(billRow)}</ul>
        </section>
      )}
      {skipped.length > 0 && (
        <section className="space-y-2" aria-labelledby="puladas">
          <h2 id="puladas" className="section-title">Puladas</h2>
          <ul className="space-y-2">{skipped.map(billRow)}</ul>
        </section>
      )}

      {overview.isSuccess && bills.length === 0 && (
        <div className="text-center py-10">
          <div className="text-5xl mb-3" aria-hidden>📅</div>
          <p className="font-semibold text-lg" style={{ fontFamily: 'var(--font-display)' }}>Nenhuma conta fixa em {monthLabel(month, 'long')}</p>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Cadastre aluguel, internet e afins uma vez; eles aparecem sozinhos todo mês.</p>
        </div>
      )}

      <section className="space-y-2" aria-labelledby="rendas">
        <div className="flex items-center justify-between">
          <h2 id="rendas" className="section-title">💰 Rendas fixas</h2>
          <button type="button" className="chip" onClick={() => setFormKind('income')}>+ Renda fixa</button>
        </div>
        {incomes.length === 0 && <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Cadastre seu salário para ele entrar todo mês.</p>}
        <ul className="space-y-2">
          {incomes.map((i) => (
            <li key={i.id} className="glass rounded-xl p-3 flex items-center gap-3">
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium truncate">{i.income.name}</span>
                <span className="block font-bold text-sm whitespace-nowrap text-green-400">{formatBRL(i.amount_cents)}</span>
                <span className="block text-xs" style={{ color: i.status === 'received' ? '#34d399' : 'var(--text-muted)' }}>
                  {i.status === 'received' ? 'Recebida' : i.status === 'skipped' ? 'Pulada este mês' : `Previsto para ${formatDateBR(i.expected_on)}`}
                </span>
              </span>
              {i.status === 'pending' && (
                <>
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => openReceive(i)} aria-label={`Marcar ${i.income.name} como recebida`}><Check size={14} aria-hidden /></button>
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => run(() => incomeAction.mutateAsync({ id: i.id, action: 'skip' }))} aria-label={`Pular ${i.income.name} neste mês`}><SkipForward size={14} aria-hidden /></button>
                </>
              )}
              {i.status !== 'pending' && (
                <button type="button" className="icon-btn icon-btn-sm" onClick={() => run(() => incomeAction.mutateAsync({ id: i.id, action: i.status === 'received' ? 'unreceive' : 'unskip' }))} aria-label={`Desfazer ${i.income.name}`}><RotateCcw size={14} aria-hidden /></button>
              )}
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => { const r = recurringIncomes.data?.find((x) => x.id === i.recurring_income_id); if (r) setEditingIncome(r) }} aria-label={`Editar ${i.income.name}`}><PencilLine size={14} aria-hidden /></button>
            </li>
          ))}
        </ul>
      </section>

      <SettleDialog
        target={settle}
        onClose={() => setSettle(null)}
        onConfirm={(body) =>
          settle!.kind === 'bill'
            ? billAction.mutateAsync({ id: settle!.id, action: 'pay', body })
            : incomeAction.mutateAsync({ id: settle!.id, action: 'receive', body })
        }
      />
      <RecurringForm kind="bill" open={formKind === 'bill' || !!editingBill} editing={editingBill} month={month}
        onClose={() => { setFormKind(null); setEditingBill(null) }} />
      <RecurringForm kind="income" open={formKind === 'income' || !!editingIncome} editing={editingIncome} month={month}
        onClose={() => { setFormKind(null); setEditingIncome(null) }} />
    </div>
  )
}
