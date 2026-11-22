import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useSelectedMonth } from '@/hooks/useSelectedMonth'
import { addMonths, currentMonthKey, monthLabel } from '@/lib/dates'

/** Seletor global de mês: ‹ Novembro 2026 › (o mês fica na URL, ?mes=AAAA-MM). */
export default function MonthSelector() {
  const [month, setMonth] = useSelectedMonth()
  const isCurrent = month === currentMonthKey()
  return (
    <div className="month-selector" role="group" aria-label="Mês">
      <button type="button" className="icon-btn icon-btn-sm" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mês anterior">
        <ChevronLeft size={16} aria-hidden />
      </button>
      <span className="month-label" aria-live="polite">{monthLabel(month)}</span>
      <button type="button" className="icon-btn icon-btn-sm" onClick={() => setMonth(addMonths(month, 1))} aria-label="Próximo mês">
        <ChevronRight size={16} aria-hidden />
      </button>
      {!isCurrent && (
        <button type="button" className="month-today" onClick={() => setMonth(currentMonthKey())}>
          Hoje
        </button>
      )}
    </div>
  )
}
