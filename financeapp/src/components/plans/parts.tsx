import { useCallback, useState, type CSSProperties, type ReactNode } from 'react'
import type { z } from 'zod'
import Field from '@/components/ui/Field'
import { CATEGORY_COLORS, CATEGORY_ICONS, EXPENSE_CATEGORIES } from '@/lib/categories'
import { addMonths, monthLabel, type MonthKey } from '@/lib/dates'
import { AppError, errorMessage } from '@/lib/errors'
import { parseBRL } from '@/lib/money'
import { useMoney } from '@/lib/queries'
import { useUI } from '@/lib/store'

/** Como `useMoney`, mas o "R$" nunca fica sozinho no fim de uma linha. */
export function useMoneyText() {
  const money = useMoney()
  return useCallback((cents: number, options?: { signed?: boolean }) => money(cents, options).replace(' ', '\u00a0'), [money])
}

/** Número principal de um cartão: moeda e centavos menores, sem estourar em telas estreitas. */
export function BigMoney({ cents, size = 'card', tone }: { cents: number; size?: 'hero' | 'card'; tone?: string }) {
  const text = useMoney()(cents)
  const parts = /^(-?R\$ )([\d.]+)(,\d{2})$/.exec(text)
  return (
    <span className="big-money-box">
      <span className={`big-money big-money-${size} ${tone ?? ''}`} style={{ '--chars': text.length } as CSSProperties}>
        {parts ? <><span className="big-money-unit">{parts[1]}</span>{parts[2]}<span className="big-money-unit">{parts[3]}</span></> : text}
      </span>
    </span>
  )
}

/** Texto digitado -> centavos. Inválido vira NaN, que o esquema recusa. */
export const toCents = (text: string) => parseBRL(text) ?? Number.NaN

/** Mensagens por campo, com um exemplo quando o valor digitado não é um número. */
export function fieldErrors(error: z.ZodError, payload: object): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) out[String(issue.path[0] ?? '_')] ??= issue.message
  for (const [key, value] of Object.entries(payload)) {
    if (key.endsWith('_cents') && Number.isNaN(value)) out[key] = 'Informe um valor, por exemplo 150,00'
  }
  return out
}

interface FormOptions { schema: z.ZodType; payload: object; save: (value: unknown) => Promise<unknown>; done: string }

/**
 * Formulário: valida com o esquema, grava e avisa. Os erros só aparecem depois da
 * primeira tentativa e somem sozinhos conforme cada campo é corrigido.
 */
export function useForm({ schema, payload, save, done }: FormOptions) {
  const toast = useUI((s) => s.toast)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  /** O que o motor recusou, válido só enquanto os dados forem os mesmos. */
  const [refused, setRefused] = useState<{ key: string; fields: Record<string, string> } | null>(null)
  const key = JSON.stringify(payload)
  const check = schema.safeParse(payload)
  const errors: Record<string, string> = tried && !check.success
    ? fieldErrors(check.error, payload)
    : refused?.key === key ? refused.fields : {}

  const reset = useCallback(() => { setTried(false); setRefused(null) }, [])
  /** Devolve `true` quando gravou. */
  const submit = async (): Promise<boolean> => {
    setTried(true)
    if (!check.success) return false
    setBusy(true)
    try {
      await save(check.data)
      toast(done)
      reset()
      return true
    } catch (e) {
      if (e instanceof AppError && e.fields) setRefused({ key, fields: e.fields })
      toast(errorMessage(e), 'error')
      return false
    } finally {
      setBusy(false)
    }
  }
  return { errors, busy, submit, reset }
}

/** Ação sem formulário (apagar, desfazer): grava e avisa. */
export function useRun() {
  const toast = useUI((s) => s.toast)
  return useCallback(async (run: () => Promise<unknown>, done: string) => {
    try {
      await run()
      toast(done)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }, [toast])
}

interface MoneyFieldProps {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  hint?: string
  big?: boolean
}

export function MoneyField({ id, label, value, onChange, error, hint, big }: MoneyFieldProps) {
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint}>
      <div className={`money-input ${big ? 'money-input-big' : ''}`}>
        <span aria-hidden>R$</span>
        <input id={id} className="fin-input" inputMode="decimal" autoComplete="off" placeholder="0,00" value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9,.]/g, ''))}
          aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined} />
      </div>
    </Field>
  )
}

interface MonthFieldProps {
  id: string
  label: string
  value: MonthKey | ''
  onChange: (value: MonthKey | '') => void
  from: MonthKey
  count: number
  /** Texto da opção vazia. Sem ele, escolher um mês é obrigatório. */
  empty?: string
  /** "Dez 2026" em vez de "dezembro de 2026", para campos estreitos. */
  short?: boolean
  error?: string
  hint?: string
}

/** Lista de meses: funciona igual em qualquer aparelho, ao contrário do campo nativo de mês. */
export function MonthField({ id, label, value, onChange, from, count, empty, short, error, hint }: MonthFieldProps) {
  const options = Array.from({ length: count }, (_, i) => addMonths(from, i))
  if (value && !options.includes(value)) options.unshift(value)
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint}>
      <select id={id} className="fin-select" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error || undefined}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((m) => <option key={m} value={m}>{short ? `${monthLabel(m, 'short')} ${m.slice(0, 4)}` : monthLabel(m, 'long')}</option>)}
      </select>
    </Field>
  )
}

export function CategoryPicker({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <fieldset>
      <legend className="field-label">Categoria</legend>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {EXPENSE_CATEGORIES.map((c) => (
          <button key={c} type="button" aria-pressed={value === c} onClick={() => onChange(c)} className="pick"
            style={value === c ? { background: `${CATEGORY_COLORS[c]}26`, borderColor: CATEGORY_COLORS[c] } : undefined}>
            <span aria-hidden>{CATEGORY_ICONS[c]}</span><span>{c}</span>
          </button>
        ))}
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
    </fieldset>
  )
}

/** Aviso curto dentro de um cartão: ícone, texto e, se fizer sentido, uma ação. */
export function Note({ tone = 'info', icon, children }: { tone?: 'info' | 'warning' | 'negative' | 'positive'; icon: ReactNode; children: ReactNode }) {
  return (
    <div className={`callout callout-${tone}`}>
      <span className="callout-icon" aria-hidden>{icon}</span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="glass rounded-2xl empty-state">
      <span className="empty-icon" aria-hidden>{icon}</span>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  )
}

export function SectionHead({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="section-head">
      <div className="min-w-0">
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
      {action}
    </div>
  )
}

/** Par rótulo e valor, para detalhes de um cartão. */
export function Facts({ items }: { items: Array<{ label: string; value: ReactNode } | null> }) {
  return (
    <dl className="facts">
      {items.filter((i) => i !== null).map((i) => (
        <div key={i.label}><dt>{i.label}</dt><dd>{i.value}</dd></div>
      ))}
    </dl>
  )
}

export function Meter({ percent, tone = 'accent', label }: { percent: number; tone?: 'accent' | 'positive' | 'warning' | 'negative'; label: string }) {
  const value = Math.min(100, Math.max(0, percent))
  return (
    <div className="meter" role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${value}%`, background: `var(--${tone})` }} />
    </div>
  )
}
