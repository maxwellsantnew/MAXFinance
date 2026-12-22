import RadioGroup from '@/components/settings/RadioGroup'
import Switch from '@/components/settings/Switch'
import Field from '@/components/ui/Field'
import { addMonths, formatDayMonth, monthLabel, todayLocal } from '@/lib/dates'
import { invoiceDates, invoiceMonthFor } from '@/lib/invoice'
import type { CardWithInvoices } from '@/lib/queries'
import { MAX_INSTALLMENTS } from '@/lib/validation'
import { aboutEach, countOf, describeSplit, LIST_MAX, totalOf, type InstallmentChoice } from './installments'

interface Props {
  id: (name: string) => string
  value: InstallmentChoice
  onChange: (patch: Partial<InstallmentChoice>) => void
  card: CardWithInvoices
  /** Valor digitado no campo de cima, ou `null` se ainda não vale. */
  cents: number | null
  money: (cents: number) => string
  errors: Record<string, string>
}

const PER_LABELS = { total: 'Valor total', each: 'Valor da parcela' }
const OTHER = 'outro'

/** À vista ou parcelado, e em que ponto está uma compra que já começou. */
export default function InstallmentFields({ id, value, onChange, card, cents, money, errors }: Props) {
  const count = countOf(value)
  const split = count !== null && count > 1
  const amount = cents !== null && cents > 0 ? cents : null
  const option = (n: number) => (amount ? `${n}x de ${aboutEach(totalOf(value, amount, n), n, money)}` : `${n}x`)
  const open = invoiceMonthFor(todayLocal(), card)
  const invoices = [addMonths(open, -1), open, addMonths(open, 1)]
  const left = split && value.ongoing ? count - value.next + 1 : (count ?? 0)

  return (
    <div className="space-y-3">
      <Field label="Parcelas" htmlFor={id('count')}>
        <select id={id('count')} className="fin-select" value={value.custom ? OTHER : value.count}
          onChange={(e) => (e.target.value === OTHER ? onChange({ custom: true, count: '' }) : onChange({ custom: false, count: e.target.value, next: 2 }))}>
          <option value="1">À vista</option>
          {Array.from({ length: LIST_MAX - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{option(n)}</option>)}
          <option value={OTHER}>Outro número de parcelas</option>
        </select>
      </Field>
      {value.custom && (
        <Field label="Quantas parcelas?" htmlFor={id('custom')} error={errors.installments} hint={`De 2 a ${MAX_INSTALLMENTS}`}>
          <input id={id('custom')} className="fin-input" inputMode="numeric" autoComplete="off" maxLength={3} value={value.count}
            onChange={(e) => onChange({ count: e.target.value.replace(/\D/g, ''), next: 2 })} aria-invalid={!!errors.installments || undefined} />
        </Field>
      )}
      {split && (
        <>
          <div>
            <p className="field-label" aria-hidden>O valor que você digitou é</p>
            <RadioGroup label="O valor que você digitou é" value={value.per} options={['total', 'each'] as const} onChange={(per) => onChange({ per })}>
              {(per) => PER_LABELS[per]}
            </RadioGroup>
          </div>
          {amount && (
            <p className="note" aria-live="polite">
              <span>
                <strong style={{ color: 'var(--text-primary)' }}>{describeSplit(totalOf(value, amount, count), count, money)}</strong>, total de{' '}
                {money(totalOf(value, amount, count))}. Cada parcela entra em uma fatura.
              </span>
            </p>
          )}
          <Switch checked={value.ongoing} onChange={(ongoing) => onChange({ ongoing, invoice: value.invoice || open })}>
            <span className="block text-sm font-medium">Já paguei algumas parcelas</span>
            <span className="block text-xs text-muted">Entram só as que faltam</span>
          </Switch>
          {value.ongoing && (
            <>
              <Field label="Próxima parcela a pagar" htmlFor={id('next')} error={errors.first_number}
                hint={`${left === 1 ? 'Falta 1 parcela' : `Faltam ${left} parcelas`}, da ${value.next} até a ${count}`}>
                <select id={id('next')} className="fin-select" value={value.next} onChange={(e) => onChange({ next: Number(e.target.value) })}>
                  {Array.from({ length: count - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>Parcela {n} de {count}</option>)}
                </select>
              </Field>
              <Field label={`A parcela ${value.next} cai na fatura de`} htmlFor={id('invoice-of')}>
                <select id={id('invoice-of')} className="fin-select" value={value.invoice || open} onChange={(e) => onChange({ invoice: e.target.value })}>
                  {invoices.map((m) => (
                    <option key={m} value={m}>{monthLabel(m, 'long').split(' ')[0]}, vence {formatDayMonth(invoiceDates(m, card).dueOn)}{m === open ? ' (aberta)' : ''}</option>
                  ))}
                </select>
              </Field>
            </>
          )}
        </>
      )}
    </div>
  )
}
