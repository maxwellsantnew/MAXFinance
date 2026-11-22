import { INSTITUTIONS } from '@/lib/categories'
import type { CardWithInvoices } from '@/lib/queries'
import type { Account } from '@/lib/types'

export type Source = { kind: 'account' | 'card'; id: string } | null

export const encodeSource = (s: Source) => (s ? `${s.kind}:${s.id}` : '')
export function decodeSource(value: string): Source {
  const [kind, id] = value.split(':')
  return (kind === 'account' || kind === 'card') && id ? { kind, id } : null
}

interface Props {
  id: string
  value: Source
  onChange: (s: Source) => void
  accounts: Account[]
  cards?: CardWithInvoices[]
  allowCards?: boolean
  placeholder?: string
  invalid?: boolean
}

/** Seleção obrigatória de "Conta ou cartão" de um lançamento. */
export default function SourceSelect({
  id, value, onChange, accounts, cards = [], allowCards = true, placeholder = 'Escolha a conta ou o cartão', invalid,
}: Props) {
  const activeAccounts = accounts.filter((a) => !a.archived)
  const activeCards = allowCards ? cards.filter((c) => !c.archived) : []
  return (
    <select
      id={id}
      className="fin-select"
      value={encodeSource(value)}
      onChange={(e) => onChange(decodeSource(e.target.value))}
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? `${id}-error` : undefined}
      required
    >
      <option value="" disabled>
        {placeholder}
      </option>
      {activeAccounts.length > 0 && (
        <optgroup label="Contas">
          {activeAccounts.map((a) => (
            <option key={a.id} value={`account:${a.id}`}>
              {(a.institution && INSTITUTIONS[a.institution]?.icon) || '🏦'} {a.name}
            </option>
          ))}
        </optgroup>
      )}
      {activeCards.length > 0 && (
        <optgroup label="Cartões de crédito">
          {activeCards.map((c) => (
            <option key={c.id} value={`card:${c.id}`}>
              💳 {c.name}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  )
}
