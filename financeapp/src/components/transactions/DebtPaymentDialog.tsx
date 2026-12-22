import Link from 'next/link'
import { Trash2 } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { formatDateBR } from '@/lib/dates'
import type { Transaction } from '@/lib/types'

interface Props {
  payment: Transaction | null
  money: (cents: number) => string
  onClose: () => void
  onDelete: (t: Transaction) => void
}

/** Pagamento de dívida não é editado aqui: mexe no saldo devedor e nos juros. */
export default function DebtPaymentDialog({ payment, money, onClose, onDelete }: Props) {
  if (!payment) return null
  return (
    <Modal
      open
      onClose={onClose}
      title="Pagamento de dívida"
      footer={
        <button type="button" className="btn-ghost is-danger w-full flex items-center justify-center gap-2" onClick={() => onDelete(payment)}>
          <Trash2 size={16} aria-hidden /> Excluir este pagamento
        </button>
      }
    >
      <p className="font-semibold">{payment.description}</p>
      <p className="text-sm text-soft">{money(payment.amount_cents)} em {formatDateBR(payment.occurred_on)}</p>
      <p className="text-sm text-soft">
        Para corrigir o valor ou a data, exclua este pagamento e registre de novo em{' '}
        <Link href="/planos" className="underline font-semibold text-accent">Planos</Link>. Assim a conta dos juros continua certa.
      </p>
    </Modal>
  )
}
