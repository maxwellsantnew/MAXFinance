import { useCallback, useState } from 'react'
import RecurringForm from '@/components/bills/RecurringForm'
import { currentMonthKey } from '@/lib/dates'

/** Abre o cadastro de renda ali mesmo, sem sair da tela. */
export default function IncomeButton({ className = 'btn-ghost', label = 'Cadastrar minha renda' }: { className?: string; label?: string }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      <RecurringForm kind="income" open={open} onClose={close} month={currentMonthKey()} />
    </>
  )
}
