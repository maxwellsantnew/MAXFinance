import type { KeyboardEvent, ReactNode } from 'react'

interface Props<T extends string> {
  label: string
  value: T
  options: readonly T[]
  onChange: (value: T) => void
  className?: string
  itemClassName?: string
  disabled?: boolean
  /** Desenho de cada opção. O texto visível é o nome lido pelo leitor de tela. */
  children: (option: T, checked: boolean) => ReactNode
}

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** Escolha única em botões: Tab entra uma vez e as setas trocam a opção. */
export default function RadioGroup<T extends string>({
  label, value, options, onChange, className = 'seg', itemClassName = 'seg-item', disabled, children,
}: Props<T>) {
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = STEP[e.key]
    if (!step || disabled) return
    e.preventDefault()
    const next = options[(options.indexOf(value) + step + options.length) % options.length]
    onChange(next)
    e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[options.indexOf(next)]?.focus()
  }
  // Sem opção marcada, o Tab precisa parar em alguma.
  const entry = options.includes(value) ? value : options[0]
  return (
    <div role="radiogroup" aria-label={label} className={className} onKeyDown={move}>
      {options.map((option) => (
        <button key={option} type="button" role="radio" aria-checked={option === value} tabIndex={option === entry ? 0 : -1}
          disabled={disabled} className={itemClassName} onClick={() => onChange(option)}>
          {children(option, option === value)}
        </button>
      ))}
    </div>
  )
}
