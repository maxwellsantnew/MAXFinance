import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useSelectedMonth } from '@/hooks/useSelectedMonth'
import { addMonths, currentMonthKey, monthLabel } from '@/lib/dates'

/** Seletor global de mês: ‹ Novembro 2026 › (o mês fica na URL, ?mes=AAAA-MM). */
export default function MonthSelector() {
  const [month, setMonth] = useSelectedMonth()
  const isCurrent = month === currentMonthKey()
  // Em telas estreitas o nome encolhe ("Dez 2026") para tudo caber na barra.
  const label = (
    <>
      <span className="month-full">{monthLabel(month)}</span>
      <span className="month-short" aria-hidden>{monthLabel(month, 'short')} {month.slice(0, 4)}</span>
    </>
  )
  return (
    <div className="month-selector" role="group" aria-label="Mês">
      <button type="button" className="icon-btn icon-btn-sm" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mês anterior">
        <ChevronLeft size={16} aria-hidden />
      </button>
      {isCurrent ? (
        <span className="month-name" aria-live="polite">{label}</span>
      ) : (
        <button type="button" className="month-name" onClick={() => setMonth(currentMonthKey())} aria-label={`${monthLabel(month)}. Voltar para o mês atual`}>
          {label}<span className="month-back">Voltar a hoje</span>
        </button>
      )}
      <button type="button" className="icon-btn icon-btn-sm" onClick={() => setMonth(addMonths(month, 1))} aria-label="Próximo mês">
        <ChevronRight size={16} aria-hidden />
      </button>
    </div>
  )
}
