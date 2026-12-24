import { useRouter } from 'next/router'
import { useState } from 'react'
import { ArchiveRestore, CreditCard, Landmark, PencilLine, PiggyBank, Plus, Receipt, Scale, TrendingUp, Wallet, type LucideIcon } from 'lucide-react'
import RadioGroup from '@/components/settings/RadioGroup'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { errorMessage } from '@/lib/errors'
import { ACCOUNT_TYPE_LABELS, INSTITUTIONS, type AccountType } from '@/lib/categories'
import { formatDayMonth } from '@/lib/dates'
import { isPaidOff } from '@/lib/invoice'
import {
  useAccounts, useCards, useDeleteAccount, useDeleteCard, useMoney, useUpdateAccount, useUpdateCard, type CardWithInvoices,
} from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { Account } from '@/lib/types'
import { AccountForm, AdjustBalanceDialog } from './AccountDialogs'
import { CardForm, InvoicesDialog, InvoiceStatusTag } from './CardDialogs'
import { groupInvoices } from './invoices'

type Pending = { kind: 'account' | 'card'; id: string; name: string } | null

const TABS = { accounts: { label: 'Contas', icon: Landmark }, cards: { label: 'Cartões', icon: CreditCard } }
const ACCOUNT_ICONS: Record<AccountType, LucideIcon> = { corrente: Landmark, poupanca: PiggyBank, investimento: TrendingUp, carteira: Wallet }

function accountKind(a: Account): string {
  const bank = a.institution && a.institution !== 'outros' ? INSTITUTIONS[a.institution]?.label : undefined
  const type = ACCOUNT_TYPE_LABELS[a.type]
  // "Nubank, conta corrente", sem repetir o que já está no nome.
  return bank && bank !== a.name && bank !== type ? `${bank}, ${type.toLowerCase()}` : type
}

export default function BanksView() {
  const accounts = useAccounts()
  const cards = useCards()
  const toast = useUI((s) => s.toast)
  // A aba fica no endereço: "/bancos#cartoes" abre direto nas faturas (sino e avisos do Início).
  const router = useRouter()
  const tab = router.asPath.endsWith('#cartoes') ? 'cards' : 'accounts'
  const setTab = (next: 'accounts' | 'cards') => {
    void router.replace(`${router.asPath.split('#')[0]}${next === 'cards' ? '#cartoes' : ''}`, undefined, { shallow: true, scroll: false })
  }
  const [accountForm, setAccountForm] = useState<{ open: boolean; editing?: Account | null }>({ open: false })
  const [cardForm, setCardForm] = useState<{ open: boolean; editing?: CardWithInvoices | null }>({ open: false })
  const [adjusting, setAdjusting] = useState<Account | null>(null)
  const [invoicesOf, setInvoicesOf] = useState<CardWithInvoices | null>(null)
  const [toDelete, setToDelete] = useState<Pending>(null)
  const [showArchived, setShowArchived] = useState(false)

  const money = useMoney()
  const patchAccount = useUpdateAccount()
  const patchCard = useUpdateCard()
  const deleteAccount = useDeleteAccount()
  const deleteCard = useDeleteCard()

  const active = (accounts.data ?? []).filter((a) => !a.archived)
  const archived = (accounts.data ?? []).filter((a) => a.archived)
  const totalBalance = active.reduce((a, acc) => a + acc.balance_cents, 0)
  const activeCards = (cards.data ?? []).filter((c) => !c.archived)
  const archivedCards = (cards.data ?? []).filter((c) => c.archived)
  const currentInvoice = invoicesOf ? cards.data?.find((c) => c.id === invoicesOf.id) ?? invoicesOf : null

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn()
      toast(ok)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }
  const archiveAccount = (a: Account) => {
    setAccountForm({ open: false })
    return run(() => patchAccount.mutateAsync({ id: a.id, input: { archived: !a.archived } }), a.archived ? 'Conta reativada.' : 'Conta arquivada. O histórico continua guardado.')
  }
  const archiveCard = (c: CardWithInvoices) => {
    setCardForm({ open: false })
    return run(() => patchCard.mutateAsync({ id: c.id, input: { archived: !c.archived } }), c.archived ? 'Cartão reativado.' : 'Cartão arquivado. O histórico continua guardado.')
  }
  const confirmDelete = async () => {
    if (!toDelete) return
    const { kind, id } = toDelete
    setToDelete(null)
    await run(() => (kind === 'account' ? deleteAccount : deleteCard).mutateAsync(id), kind === 'account' ? 'Conta excluída.' : 'Cartão excluído.')
  }

  const accountCard = (a: Account) => {
    const Icon = ACCOUNT_ICONS[a.type]
    return (
      <li key={a.id} className="glass rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <span className="row-icon" aria-hidden><Icon size={18} /></span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-sm break-words">{a.name}</span>
            <span className="block text-xs text-muted">{accountKind(a)}</span>
          </span>
          <span className={`font-bold whitespace-nowrap ${a.balance_cents < 0 ? 'text-negative' : ''}`}>{money(a.balance_cents)}</span>
        </div>
        <div className="card-actions">
          {a.archived
            ? <button type="button" className="link-btn" onClick={() => archiveAccount(a)} aria-label={`Reativar ${a.name}`}><ArchiveRestore size={16} aria-hidden /> Reativar</button>
            : <button type="button" className="link-btn" onClick={() => setAdjusting(a)} aria-label={`Ajustar saldo de ${a.name}`}><Scale size={16} aria-hidden /> Ajustar saldo</button>}
          <button type="button" className="link-btn" onClick={() => setAccountForm({ open: true, editing: a })} aria-label={`Editar ${a.name}`}><PencilLine size={16} aria-hidden /> Editar</button>
        </div>
      </li>
    )
  }

  const cardItem = (card: CardWithInvoices) => {
    const used = Math.max(0, card.limit_cents - card.available_cents)
    const pct = card.limit_cents > 0 ? Math.min(100, Math.round((used / card.limit_cents) * 100)) : 0
    const pending = groupInvoices(card).unpaid.find((i) => i.status !== 'aberta')
    const open = card.open_invoice
    return (
      <li key={card.id} className="glass rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-3">
          <span className="row-icon" aria-hidden><CreditCard size={18} /></span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-sm break-words">{card.name}</span>
            <span className="block text-xs text-muted">Fecha dia {card.closing_day}, vence dia {card.due_day}</span>
          </span>
        </div>
        {pending && (
          <div className="note">
            <span>
              <InvoiceStatusTag status={pending.status} />
              <span className="block mt-0.5">Falta pagar <strong style={{ color: 'var(--text-primary)' }}>{money(pending.remaining_cents)}</strong>. {pending.status === 'vencida' ? 'Venceu' : 'Vence'} em {formatDayMonth(pending.due_on)}.</span>
            </span>
          </div>
        )}
        <div>
          <p className="text-xs text-muted">Fatura aberta agora</p>
          <p className="big-number">{money(open?.remaining_cents ?? 0)}</p>
          {open && open.payments_cents > 0 && (
            <p className={`text-xs ${isPaidOff(open) ? 'text-positive' : 'text-muted'}`}>
              {isPaidOff(open) ? `Já paga: ${money(open.payments_cents)}. Compras novas voltam a somar aqui.` : `Já pagou ${money(open.payments_cents)} de ${money(open.total_cents)}.`}
            </p>
          )}
          {open && <p className="text-xs text-muted">Fecha em {formatDayMonth(open.closing_on)} e vence em {formatDayMonth(open.due_on)}</p>}
        </div>
        <div>
          <div className="progress-bar" role="progressbar" aria-label="Limite usado" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="progress-fill" style={{ width: `${pct}%`, background: pct > 80 ? 'var(--negative)' : 'var(--accent)' }} />
          </div>
          <p className="text-xs text-muted mt-2">
            {card.limit_cents === 0 ? 'Limite não informado.' : `${pct}% do limite usado. Livre: ${money(card.available_cents)} de ${money(card.limit_cents)}.`}
          </p>
        </div>
        <div className="card-actions">
          <button type="button" className="link-btn" onClick={() => setInvoicesOf(card)} aria-label={`${pending ? 'Ver e pagar faturas' : 'Ver faturas'} de ${card.name}`}><Receipt size={16} aria-hidden /> {pending ? 'Ver e pagar' : 'Ver faturas'}</button>
          <button type="button" className="link-btn" onClick={() => setCardForm({ open: true, editing: card })} aria-label={`Editar ${card.name}`}><PencilLine size={16} aria-hidden /> Editar</button>
        </div>
      </li>
    )
  }

  return (
    <div className="page">
      <div>
        <h1 className="text-xl font-bold">Bancos e cartões</h1>
        <p className="text-xs mt-0.5 text-muted">Os saldos saem dos seus lançamentos</p>
      </div>

      <RadioGroup label="O que ver" value={tab} options={['accounts', 'cards'] as const} onChange={setTab} itemClassName="seg-item seg-row">
        {(t) => {
          const { label, icon: Icon } = TABS[t]
          return <><Icon size={18} aria-hidden /><span>{label}</span></>
        }}
      </RadioGroup>

      {tab === 'accounts' && (
        <section className="space-y-3" aria-label="Contas">
          {active.length > 0 && (
            <div className="glass rounded-2xl p-4">
              <p className="text-xs text-muted">Total nas contas hoje</p>
              <p className={`big-number ${totalBalance < 0 ? 'text-negative' : ''}`}>{money(totalBalance)}</p>
              <p className="text-xs text-muted">{active.length === 1 ? 'Em 1 conta' : `Somando ${active.length} contas`}. Fatura de cartão não entra aqui.</p>
            </div>
          )}
          {accounts.isPending && <div className="shimmer rounded-2xl h-20" role="status" aria-label="Carregando" />}
          {accounts.isSuccess && active.length === 0 && (
            <div className="empty">
              <Landmark size={32} aria-hidden />
              <p className="font-semibold">Nenhuma conta ainda</p>
              <p className="text-sm text-muted">Cadastre onde fica seu dinheiro: banco, poupança ou a carteira.</p>
            </div>
          )}
          <ul className="card-grid">{active.map(accountCard)}</ul>
          <button type="button" className="add-row" onClick={() => setAccountForm({ open: true })}><Plus size={16} aria-hidden /> Adicionar conta</button>
          {archived.length > 0 && (
            <>
              <button type="button" className="link-btn" aria-expanded={showArchived} onClick={() => setShowArchived((v) => !v)}>
                {showArchived ? 'Esconder' : 'Mostrar'} contas arquivadas ({archived.length})
              </button>
              {showArchived && <ul className="card-grid">{archived.map(accountCard)}</ul>}
            </>
          )}
        </section>
      )}

      {tab === 'cards' && (
        <section className="space-y-3" aria-label="Cartões">
          {cards.isPending && <div className="shimmer rounded-2xl h-20" role="status" aria-label="Carregando" />}
          {cards.isSuccess && activeCards.length === 0 && (
            <div className="empty">
              <CreditCard size={32} aria-hidden />
              <p className="font-semibold">Nenhum cartão ainda</p>
              <p className="text-sm text-muted">Cadastre seu cartão de crédito para acompanhar faturas e parcelas.</p>
            </div>
          )}
          <ul className="card-grid">{activeCards.map(cardItem)}</ul>
          <button type="button" className="add-row" onClick={() => setCardForm({ open: true })}><Plus size={16} aria-hidden /> Adicionar cartão</button>
          {archivedCards.length > 0 && (
            <div>
              <h2 className="day-title">Cartões arquivados</h2>
              <ul className="glass rounded-2xl list">
                {archivedCards.map((c) => (
                  <li key={c.id} className="list-row">
                    <span className="flex-1 min-w-0 text-sm break-words">{c.name}</span>
                    <button type="button" className="link-btn" onClick={() => archiveCard(c)} aria-label={`Reativar ${c.name}`}><ArchiveRestore size={16} aria-hidden /> Reativar</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <AccountForm open={accountForm.open} editing={accountForm.editing} onClose={() => setAccountForm({ open: false })} onArchive={archiveAccount}
        onDelete={(a) => { setAccountForm({ open: false }); setToDelete({ kind: 'account', id: a.id, name: a.name }) }} />
      <AdjustBalanceDialog account={adjusting} onClose={() => setAdjusting(null)} />
      <CardForm open={cardForm.open} editing={cardForm.editing} onClose={() => setCardForm({ open: false })} onArchive={archiveCard}
        onDelete={(c) => { setCardForm({ open: false }); setToDelete({ kind: 'card', id: c.id, name: c.name }) }} />
      <InvoicesDialog card={currentInvoice} onClose={() => setInvoicesOf(null)} />
      <ConfirmDialog
        open={!!toDelete}
        title={`Excluir ${toDelete?.name}?`}
        message={
          toDelete?.kind === 'account'
            ? 'Só dá para excluir uma conta sem lançamentos. Se ela já foi usada, arquive: ela sai da lista e o histórico continua.'
            : 'Só dá para excluir um cartão sem compras. Se ele já foi usado, arquive: ele sai da lista e o histórico continua.'
        }
        confirmLabel="Excluir"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
