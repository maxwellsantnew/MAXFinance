import Field from '@/components/ui/Field'
import type { SignedAmount } from './balance'

interface FieldProps {
  id: string
  label: string
  value: SignedAmount
  onChange: (value: SignedAmount) => void
  error?: string
}

export function BalanceField({ id, label, value, onChange, error }: FieldProps) {
  return (
    <Field label={label} htmlFor={id} error={error}>
      <div className="sec-money">
        <span aria-hidden>{value.negative ? '- R$' : 'R$'}</span>
        <input id={id} className="fin-input" inputMode="decimal" autoComplete="off" placeholder="0,00" value={value.text}
          aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange({ text: e.target.value.replace(/[^0-9,.]/g, ''), negative: value.negative || e.target.value.includes('-') })} />
      </div>
    </Field>
  )
}

/** Fica fora do par de campos para o texto não quebrar em telas estreitas. */
export function NegativeCheck({ value, onChange }: Pick<FieldProps, 'value' | 'onChange'>) {
  return (
    <label className="sec-check">
      <input type="checkbox" checked={value.negative} onChange={(e) => onChange({ ...value, negative: e.target.checked })} />
      <span>A conta está no negativo</span>
    </label>
  )
}
