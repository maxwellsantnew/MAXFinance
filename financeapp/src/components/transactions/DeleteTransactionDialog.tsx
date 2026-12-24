import { useEffect, useState } from 'react'
import RadioGroup from '@/components/settings/RadioGroup'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Modal from '@/components/ui/Modal'
import { errorMessage } from '@/lib/errors'
import { useCards, useDeleteInstallments, useDeleteTransaction, useInstallmentGroups, useMoney } from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { Transaction } from '@/lib/types'

type Scope = 'one' | 'future' | 'all'

const plural = (n: number) => (n === 1 ? '1 parcela' : `${n} parcelas`)

/** O que acontece com o que estava ligado a este lançamento. */
function consequence(t: Transaction, money: (cents: number) => string): string {
  const what = `"${t.description}", de ${money(t.amount_cents)}`
  if (t.debt_id) return `${what}, é o pagamento de uma dívida. Ao excluir, a dívida volta ao valor de antes e a parcela fica em aberto de novo.`
  if (t.bill_occurrence_id) return `${what}, é o pagamento de uma conta fixa. Ao excluir, a conta volta para "falta pagar".`
  if (t.income_occurrence_id) return `${what}, é o recebimento de uma renda fixa. Ao excluir, ela volta para "falta receber".`
  if (t.type === 'transfer' && t.card_id) return `${what}. Ao excluir, esse valor volta a ficar em aberto na fatura.`
  if (t.type === 'transfer') return `${what}. Ao excluir, o dinheiro volta para a conta de origem nas suas contas do app.`
  if (t.category === 'ajuste') return `${what}. Ao excluir, o saldo volta ao que era antes do ajuste.`
  return `${what}, sai da lista e o saldo é calculado de novo. Não dá para desfazer.`
}

export default function DeleteTransactionDialog({ target, onClose }: { target: Transaction | null; onClose: () => void }) {
  const toast = useUI((s) => s.toast)
  const money = useMoney()
  const removeOne = useDeleteTransaction()
  const removeGroup = useDeleteInstallments()
  const groups = useInstallmentGroups().data
  const cards = useCards().data
  const [scope, setScope] = useState<Scope>('one')
  useEffect(() => setScope('one'), [target])

  if (!target) return null
  const group = target.installment_group ? groups?.find((g) => g.group === target.installment_group) : undefined
  const open = cards?.find((c) => c.id === target.card_id)?.open_invoice?.invoice_month ?? ''
  // Mesma regra do motor: "as que faltam" são as faturas depois da que está aberta.
  const future = group?.rows.filter((r) => (r.invoice_month ?? '') > open) ?? []
  const counts: Record<Scope, number> = { one: 1, future: future.length, all: group?.rows.length ?? 1 }

  const remove = async () => {
    try {
      if (scope === 'one' || !group) await removeOne.mutateAsync(target.id)
      else await removeGroup.mutateAsync({ group: group.group, scope })
      toast(group ? `${plural(counts[scope])} ${counts[scope] === 1 ? 'excluída' : 'excluídas'}.` : 'Lançamento excluído.')
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }
  const busy = removeOne.isPending || removeGroup.isPending

  if (!group || group.rows.length === 1) {
    return (
      <ConfirmDialog open title="Excluir lançamento?" message={consequence(target, money)} confirmLabel="Excluir" danger busy={busy}
        onConfirm={remove} onCancel={onClose} />
    )
  }

  const scopes: Scope[] = future.length > 0 && future.length < group.rows.length ? ['one', 'future', 'all'] : ['one', 'all']
  const text: Record<Scope, [string, string]> = {
    one: ['Só esta parcela', `Parcela ${target.installment_number} de ${target.installment_total}, de ${money(target.amount_cents)}`],
    future: ['As próximas parcelas', `Da ${future[0]?.installment_number} até a ${future[future.length - 1]?.installment_number}. Para quando você quitou antes. A da fatura aberta continua.`],
    all: ['A compra inteira', `${plural(group.rows.length)}, inclusive as que já passaram`],
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="O que você quer excluir?"
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn-danger" onClick={remove} disabled={busy}>{busy ? 'Aguarde…' : `Excluir ${plural(counts[scope])}`}</button>
        </div>
      }
    >
      <p className="text-sm text-soft">“{target.description}” é uma compra parcelada em {target.installment_total} vezes.</p>
      <RadioGroup label="O que excluir" value={scope} options={scopes} onChange={setScope} className="choice-list" itemClassName="choice">
        {(option) => (
          <>
            <span className="choice-dot" aria-hidden />
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{text[option][0]}</span>
              <span className="block text-xs text-muted mt-0.5">{text[option][1]}</span>
            </span>
          </>
        )}
      </RadioGroup>
      <p className="field-hint">As faturas e o limite do cartão são calculados de novo. Não dá para desfazer.</p>
    </Modal>
  )
}
