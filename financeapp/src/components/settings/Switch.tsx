import type { ReactNode } from 'react'

interface Props {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Nome lido pelo leitor de tela quando não há texto ao lado. */
  label?: string
  disabled?: boolean
  children?: ReactNode
}

/** Chave liga/desliga. Com `children`, a linha inteira pode ser tocada. */
export default function Switch({ checked, onChange, label, disabled, children }: Props) {
  return (
    <label className="switch-row">
      {children && <span className="flex-1 min-w-0">{children}</span>}
      <input type="checkbox" role="switch" className="switch" checked={checked} disabled={disabled} aria-label={label}
        onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}
