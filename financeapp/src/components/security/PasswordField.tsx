import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import Field from '@/components/ui/Field'

interface Props {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: 'new-password' | 'current-password'
  error?: string | null
  hint?: string
}

/** Campo de senha com botão para mostrar o que foi digitado. */
export default function PasswordField({ id, label, value, onChange, autoComplete, error, hint }: Props) {
  const [visible, setVisible] = useState(false)
  return (
    <Field label={label} htmlFor={id} error={error ?? undefined} hint={hint}>
      <div className="sec-password">
        <input
          id={id} className="fin-input" type={visible ? 'text' : 'password'} value={value} autoComplete={autoComplete}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={200} onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
        />
        <button type="button" onClick={() => setVisible((v) => !v)} aria-pressed={visible} aria-label={visible ? 'Esconder senha' : 'Mostrar senha'}>
          {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </div>
    </Field>
  )
}
