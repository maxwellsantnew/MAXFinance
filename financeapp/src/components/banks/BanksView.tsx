import { useState } from 'react'
import { Archive, ArchiveRestore, CreditCard as CardIcon, PencilLine, Plus, Receipt, Scale, Trash2 } from 'lucide-react'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { errorMessage } from '@/lib/api/client'
import { ACCOUNT_TYPE_LABELS, institutionIcon } from '@/lib/categories'
import { formatDateBR } from '@/lib/dates'
import { formatBRL } from '@/lib/money'
import { useAccounts, useApiMutation, useCards, type CardWithInvoices } from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { Account } from '@/lib/types'
import { AccountForm, AdjustBalanceDialog } from './AccountDialogs'
import { CardForm, INVOICE_STATUS, InvoicesDialog } from './CardDialogs'

type Pending = { kind: 'account' | 'card'; id: string; name: string } | null

export default function BanksView() {
  const accounts = useAccounts()
  const cards = useCards()
  const toast = useUI((s) => s.toast)
  const [tab, setTab] = useState<'accounts' | 'cards'>('accounts')
  const [accountForm, setAccountForm] = useState<{ open: boolean; editing?: Account | null }>({ open: false })
  const [cardForm, setCardForm] = useState<{ open: boolean; editing?: CardWithInvoices | null }>({ open: false })
  const [adjusting, setAdjusting] = useState<Account | null>(null)
  const [invoicesOf, setInvoicesOf] = useState<CardWithInvoices | null>(null)
  const [toDelete, setToDelete] = useState<Pending>(null)
  const [showArchived, setShowArchived] = useState(false)

  const patchAccount = useApiMutation<{ id: string; body: Record<string, unknown> }>('PATCH', (v) => `/api/accounts/${v.id}`)
  const patchCard = useApiMutation<{ id: string; body: Record<string, unknown> }>('PATCH', (v) => `/api/cards/${v.id}`)
  const deleteAccount = useApiMutation<{ id: string }>('DELETE', (v) => `/api/accounts/${v.id}`)
  const deleteCard = useApiMutation<{ id: string }>('DELETE', (v) => `/api/cards/${v.id}`)

  const active = (accounts.data ?? []).filter((a) => !a.archived)
  const archived = (accounts.data ?? []).filter((a) => a.archived)
  const totalBalance = active.reduce((a, acc) => a + acc.balance_cents, 0)
  const activeCards = (cards.data ?? []).filter((c) => !c.archived)
  const currentInvoice = invoicesOf ? cards.data?.find((c) => c.id === invoicesOf.id) ?? invoicesOf : null

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn()
      toast(ok)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const target = toDelete
    setToDelete(null)
    await run(
      () => (target.kind === 'account' ? deleteAccount : deleteCard).mutateAsync({ id: target.id }),
      `${target.kind === 'account' ? 'Conta' : 'Cartão'} excluído(a).`,
    )
  }

  const accountCard = (a: Account) => (
    <li key={a.id} className="glass rounded-2xl p-4">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ background: 'var(--bg-card2)' }} aria-hidden>
          {institutionIcon(a.institution)}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-sm truncate">{a.name}</span>
          <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>{ACCOUNT_TYPE_LABELS[a.type]} · desde {formatDateBR(a.opening_date)}</span>
        </span>
        <span className={`font-bold whitespace-nowrap ${a.balance_cents >= 0 ? 'text-green-400' : 'text-red-400'}`}>{formatBRL(a.balance_cents)}</span>
      </div>
      <div className="flex gap-2 mt-3 justify-end">
        {!a.archived && (
          <button type="button" className="chip flex items-center gap-1" onClick={() => setAdjusting(a)}>
            <Scale size={12} aria-hidden /> Ajustar saldo
          </button>
        )}
        <button type="button" className="icon-btn icon-btn-sm" onClick={() => setAccountForm({ open: true, editing: a })} aria-label={`Editar ${a.name}`}>
          <PencilLine size={14} aria-hidden />
        </button>
        <button type="button" className="icon-btn icon-btn-sm"
          onClick={() => run(() => patchAccount.mutateAsync({ id: a.id, body: { archived: !a.archived } }), a.archived ? 'Conta reativada.' : 'Conta arquivada.')}
          aria-label={a.archived ? `Reativar ${a.name}` : `Arquivar ${a.name}`}>
          {a.archived ? <ArchiveRestore size={14} aria-hidden /> : <Archive size={14} aria-hidden />}
        </button>
        <button type="button" className="icon-btn icon-btn-sm icon-btn-danger" onClick={() => setToDelete({ kind: 'account', id: a.id, name: a.name })} aria-label={`Excluir ${a.name}`}>
          <Trash2 size={14} aria-hidden />
        </button>
      </div>
    </li>
  )

  return (
    <div className="page">
      <div>
        <h1 className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>Bancos e cartões</h1>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>Saldos calculados a partir dos lançamentos</p>
      </div>

      <div className="flex gap-2" role="tablist" aria-label="Tipo">
        {(['accounts', 'cards'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold min-h-[44px]"
            style={{
              background: tab === t ? 'var(--accent)' : 'var(--bg-card2)',
              color: tab === t ? 'white' : 'var(--text-secondary)',
              border: `1px solid ${tab === t ? 'var(--accent)' : 'var(--border)'}`,
            }}>
            {t === 'accounts' ? '🏦 Contas' : '💳 Cartões'}
          </button>
        ))}
      </div>

      {tab === 'accounts' && (
        <section className="space-y-3" role="tabpanel" aria-label="Contas">
          <div className="glass rounded-2xl p-4 flex justify-between items-center">
            <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>Total em contas hoje</span>
            <span className={`font-bold text-xl ${totalBalance >= 0 ? 'text-green-400' : 'text-red-400'}`} style={{ fontFamily: 'var(--font-display)' }}>{formatBRL(totalBalance)}</span>
          </div>
          {accounts.isLoading && <div className="shimmer rounded-2xl h-20" aria-label="Carregando" />}
          <ul className="space-y-3">{active.map(accountCard)}</ul>
          <button type="button" className="w-full py-3 rounded-2xl flex items-center justify-center gap-2 text-sm font-medium min-h-[48px]"
            style={{ background: 'var(--bg-card2)', border: '1px dashed var(--border-light)', color: 'var(--text-secondary)' }}
            onClick={() => setAccountForm({ open: true })}>
            <Plus size={16} aria-hidden /> Adicionar conta
          </button>
          {archived.length > 0 && (
            <>
              <button type="button" className="text-xs underline" style={{ color: 'var(--text-secondary)' }} onClick={() => setShowArchived((v) => !v)}>
                {showArchived ? 'Esconder' : 'Mostrar'} contas arquivadas ({archived.length})
              </button>
              {showArchived && <ul className="space-y-3 opacity-80">{archived.map(accountCard)}</ul>}
            </>
          )}
        </section>
      )}

      {tab === 'cards' && (
        <section className="space-y-3" role="tabpanel" aria-label="Cartões">
          {cards.isLoading && <div className="shimmer rounded-2xl h-20" aria-label="Carregando" />}
          <ul className="space-y-3">
            {activeCards.map((card) => {
              const used = card.limit_cents - card.available_cents
              const pct = card.limit_cents > 0 ? Math.min(100, (used / card.limit_cents) * 100) : 0
              const pendingInvoice = card.invoices.find((i) => i.status === 'vencida' || i.status === 'fechada')
              return (
                <li key={card.id} className="glass rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--bg-card2)' }} aria-hidden><CardIcon size={18} /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-semibold text-sm truncate">{card.name}</span>
                      <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>Fecha dia {card.closing_day} · vence dia {card.due_day}</span>
                    </span>
                    <button type="button" className="icon-btn icon-btn-sm" onClick={() => setCardForm({ open: true, editing: card })} aria-label={`Editar ${card.name}`}><PencilLine size={14} aria-hidden /></button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div><p className="text-xs" style={{ color: 'var(--text-muted)' }}>Fatura aberta</p><p className="text-sm font-semibold">{formatBRL(card.open_invoice?.total_cents ?? 0)}</p></div>
                    <div><p className="text-xs" style={{ color: 'var(--text-muted)' }}>Usado</p><p className="text-sm font-semibold text-red-400">{formatBRL(Math.max(0, used))}</p></div>
                    <div><p className="text-xs" style={{ color: 'var(--text-muted)' }}>Disponível</p><p className="text-sm font-semibold text-green-400">{formatBRL(card.available_cents)}</p></div>
                  </div>
                  <div className="progress-bar" role="progressbar" aria-label="Limite usado" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="progress-fill" style={{ width: `${pct}%`, background: pct > 80 ? 'linear-gradient(90deg, #f59e0b, #ef4444)' : 'linear-gradient(90deg, #3b82f6, #10b981)' }} />
                  </div>
                  {pendingInvoice && (
                    <p className="text-xs" style={{ color: INVOICE_STATUS[pendingInvoice.status].color }}>
                      Fatura {INVOICE_STATUS[pendingInvoice.status].label.toLowerCase()}: falta pagar {formatBRL(pendingInvoice.remaining_cents)} (vence {formatDateBR(pendingInvoice.due_on)})
                    </p>
                  )}
                  <div className="flex gap-2 justify-end">
                    <button type="button" className="chip flex items-center gap-1" onClick={() => setInvoicesOf(card)}><Receipt size={12} aria-hidden /> Faturas</button>
                    <button type="button" className="icon-btn icon-btn-sm" onClick={() => run(() => patchCard.mutateAsync({ id: card.id, body: { archived: true } }), 'Cartão arquivado.')} aria-label={`Arquivar ${card.name}`}><Archive size={14} aria-hidden /></button>
                    <button type="button" className="icon-btn icon-btn-sm icon-btn-danger" onClick={() => setToDelete({ kind: 'card', id: card.id, name: card.name })} aria-label={`Excluir ${card.name}`}><Trash2 size={14} aria-hidden /></button>
                  </div>
                </li>
              )
            })}
          </ul>
          <button type="button" className="w-full py-3 rounded-2xl flex items-center justify-center gap-2 text-sm font-medium min-h-[48px]"
            style={{ background: 'var(--bg-card2)', border: '1px dashed var(--border-light)', color: 'var(--text-secondary)' }}
            onClick={() => setCardForm({ open: true })}>
            <Plus size={16} aria-hidden /> Adicionar cartão
          </button>
          {(cards.data ?? []).some((c) => c.archived) && (
            <ul className="space-y-2">
              {(cards.data ?? []).filter((c) => c.archived).map((c) => (
                <li key={c.id} className="flex items-center justify-between text-sm opacity-80">
                  <span>💳 {c.name} (arquivado)</span>
                  <button type="button" className="chip" onClick={() => run(() => patchCard.mutateAsync({ id: c.id, body: { archived: false } }), 'Cartão reativado.')}>Reativar</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <AccountForm open={accountForm.open} editing={accountForm.editing} onClose={() => setAccountForm({ open: false })} />
      <AdjustBalanceDialog account={adjusting} onClose={() => setAdjusting(null)} />
      <CardForm open={cardForm.open} editing={cardForm.editing} onClose={() => setCardForm({ open: false })} />
      <InvoicesDialog card={currentInvoice} onClose={() => setInvoicesOf(null)} />
      <ConfirmDialog
        open={!!toDelete}
        title={`Excluir ${toDelete?.name}?`}
        message={
          toDelete?.kind === 'account'
            ? 'Só é possível excluir uma conta sem lançamentos. Se ela tiver histórico, arquive em vez de excluir.'
            : 'Só é possível excluir um cartão sem compras. Se ele tiver histórico, arquive em vez de excluir.'
        }
        confirmLabel="Excluir"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
