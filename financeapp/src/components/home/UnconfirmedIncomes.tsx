import Link from 'next/link'
import { Banknote } from 'lucide-react'
import { friendlyDate } from '@/components/plans/logic'
import { Note, useMoneyText } from '@/components/plans/parts'
import { type FreeUntilPayday } from '@/lib/queries'

/** Rendas que já deviam ter caído. Enquanto não são marcadas, o dinheiro não entra na conta. */
export default function UnconfirmedIncomes({ free }: { free: FreeUntilPayday }) {
  const money = useMoneyText()
  if (free.unconfirmed_incomes.length === 0) return null
  return (
    <Note tone="warning" icon={<Banknote size={18} />}>
      {free.unconfirmed_incomes.map((i) => (
        <p key={i.id}><strong>{i.label}</strong> de {money(i.amount_cents)} era para {friendlyDate(i.expected_on)}. Já caiu?</p>
      ))}
      <p>Marque como recebida para entrar na conta. <Link href="/contas" className="text-link">Abrir Contas</Link></p>
    </Note>
  )
}
