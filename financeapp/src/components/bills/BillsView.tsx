import { useState } from 'react'
import { CalendarCheck, Plus } from 'lucide-react'
import { useSelectedMonth } from '@/hooks/useSelectedMonth'
import { errorMessage } from '@/lib/errors'
import { monthLabel } from '@/lib/dates'
import { useBillAction, useIncomeAction, useMoney, useMonth, useRecurringBills, useRecurringIncomes, useToday } from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { BillOccurrence, IncomeOccurrence, RecurringBill, RecurringIncome } from '@/lib/types'
import { BillRow, IncomeRow, StartsLater } from './BillRow'
import RecurringForm from './RecurringForm'
import SettleDialog, { type SettleTarget } from './SettleDialog'

export default function BillsView() {
  const [month] = useSelectedMonth()
  const today = useToday()
  const overview = useMonth(month)
  const recurringBills = useRecurringBills().data
  const recurringIncomes = useRecurringIncomes().data
  const billAction = useBillAction()
  const incomeAction = useIncomeAction()
  const money = useMoney()
  const toast = useUI((s) => s.toast)

  const [settle, setSettle] = useState<SettleTarget | null>(null)
  const [formKind, setFormKind] = useState<'bill' | 'income' | null>(null)
  const [editingBill, setEditingBill] = useState<RecurringBill | null>(null)
  const [editingIncome, setEditingIncome] = useState<RecurringIncome | null>(null)

  const bills = overview.data?.bills ?? []
  const incomes = overview.data?.incomes ?? []
  const olderOverdue = (overview.data?.overdue ?? []).filter((o) => o.month < month)
  const later = <T extends RecurringBill | RecurringIncome>(rows: T[] | undefined) =>
    (rows ?? []).filter((r) => r.active && r.start_month > month && (r.end_month === null || r.end_month >= r.start_month))
  const [laterBills, laterIncomes] = [later(recurringBills), later(recurringIncomes)]
  const of = (status: BillOccurrence['status']) => bills.filter((b) => b.status === status)
  const [pending, paid, skipped] = [of('pending'), of('paid'), of('skipped')]
  const sum = (rows: BillOccurrence[]) => rows.reduce((a, b) => a + b.amount_cents, 0)
  const [left, done] = [sum(pending), sum(paid)]

  const run = async (fn: () => Promise<unknown>, message: string) => {
    try {
      await fn()
      toast(message)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const billRow = (b: BillOccurrence) => (
    <BillRow key={b.id} bill={b} month={month} today={today} money={money}
      onPay={() => setSettle({ kind: 'bill', id: b.id, name: b.bill.name, amount_cents: b.amount_cents, date: b.due_on, default_account_id: b.bill.account_id })}
      onUndo={() => run(() => billAction.mutateAsync({ id: b.id, action: b.status === 'paid' ? 'unpay' : 'unskip' }), `${b.bill.name} voltou para "falta pagar".`)}
      onEdit={() => setEditingBill(recurringBills?.find((r) => r.id === b.recurring_bill_id) ?? null)} />
  )
  const incomeRow = (i: IncomeOccurrence) => (
    <IncomeRow key={i.id} income={i} today={today} money={money}
      onReceive={() => setSettle({ kind: 'income', id: i.id, name: i.income.name, amount_cents: i.amount_cents, date: i.expected_on, default_account_id: i.income.account_id })}
      onUndo={() => run(() => incomeAction.mutateAsync({ id: i.id, action: i.status === 'received' ? 'unreceive' : 'unskip' }), `${i.income.name} voltou para "falta receber".`)}
      onEdit={() => setEditingIncome(recurringIncomes?.find((r) => r.id === i.recurring_income_id) ?? null)} />
  )
  const group = (title: string, rows: BillOccurrence[]) => rows.length > 0 && (
    <section aria-label={title}>
      <h2 className="group-title">{title}</h2>
      <ul className="glass rounded-2xl list">{rows.map(billRow)}</ul>
    </section>
  )

  return (
    <div className="page">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">Contas do mês</h1>
          <p className="text-xs mt-0.5 text-muted">{monthLabel(month, 'long')}</p>
        </div>
        <button type="button" className="btn-primary tight flex items-center gap-1.5 whitespace-nowrap" onClick={() => setFormKind('bill')}>
          <Plus size={16} aria-hidden /> Conta fixa
        </button>
      </div>

      {overview.isPending && <div className="shimmer rounded-2xl h-24" role="status" aria-label="Carregando" />}

      {left + done > 0 && (
        <section className="glass rounded-2xl p-4" aria-label="Resumo das contas">
          <p className="text-xs text-muted">Falta pagar neste mês</p>
          <p className="big-number">{money(left)}</p>
          <div className="progress-bar mt-2" role="progressbar" aria-label="Contas pagas" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((done / (left + done)) * 100)}>
            <div className="progress-fill" style={{ width: `${(done / (left + done)) * 100}%`, background: 'var(--accent)' }} />
          </div>
          <p className="text-xs text-muted mt-2">{left === 0 ? `Tudo pago: ${money(done)}.` : `Já pagou ${money(done)} de ${money(left + done)}.`}</p>
        </section>
      )}

      {group('Atrasadas de outros meses', olderOverdue)}
      {group('Falta pagar', pending)}

      {laterBills.length > 0 && (
        <section aria-label="Contas que começam depois">
          <h2 className="group-title">Começam depois</h2>
          <ul className="glass rounded-2xl list">
            {laterBills.map((b) => <StartsLater key={b.id} item={b} category={b.category} money={money} onEdit={() => setEditingBill(b)} />)}
          </ul>
        </section>
      )}

      {overview.isSuccess && bills.length + laterBills.length === 0 && (
        <div className="empty">
          <CalendarCheck size={32} aria-hidden />
          <p className="font-semibold">Nenhuma conta fixa em {monthLabel(month, 'long')}</p>
          <p className="text-sm text-muted">Cadastre aluguel, internet e outras uma vez. Elas aparecem sozinhas todo mês.</p>
        </div>
      )}

      <section aria-label="Rendas fixas">
        <div className="flex items-center justify-between gap-2">
          <h2 className="group-title">Rendas fixas</h2>
          <button type="button" className="link-btn" onClick={() => setFormKind('income')}><Plus size={16} aria-hidden /> Renda fixa</button>
        </div>
        {incomes.length + laterIncomes.length === 0
          ? <p className="text-sm text-muted">Cadastre seu salário. O app usa o dia dele para calcular quanto está livre até lá.</p>
          : (
            <ul className="glass rounded-2xl list">
              {incomes.map(incomeRow)}
              {laterIncomes.map((i) => <StartsLater key={i.id} item={i} category="receita" money={money} onEdit={() => setEditingIncome(i)} />)}
            </ul>
          )}
      </section>

      {group('Pagas', paid)}
      {group('Fora deste mês', skipped)}

      <SettleDialog
        target={settle}
        onClose={() => setSettle(null)}
        onConfirm={(body) =>
          settle!.kind === 'bill'
            ? billAction.mutateAsync({ id: settle!.id, action: 'pay', body })
            : incomeAction.mutateAsync({ id: settle!.id, action: 'receive', body })
        }
        onSkip={() => (settle!.kind === 'bill' ? billAction : incomeAction).mutateAsync({ id: settle!.id, action: 'skip' })}
      />
      <RecurringForm kind="bill" open={formKind === 'bill' || !!editingBill} editing={editingBill} month={month}
        onClose={() => { setFormKind(null); setEditingBill(null) }} />
      <RecurringForm kind="income" open={formKind === 'income' || !!editingIncome} editing={editingIncome} month={month}
        onClose={() => { setFormKind(null); setEditingIncome(null) }} />
    </div>
  )
}
