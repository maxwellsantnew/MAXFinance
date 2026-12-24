import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'

interface Props {
  /** Nome desta etapa, lido ao entrar nela. */
  label: string
  children: ReactNode
  onSubmit?: () => void
}

/** Uma etapa dentro de uma janela: recebe o foco ao aparecer, para o leitor de tela acompanhar. */
export default function Stage({ label, children, onSubmit }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit?.()
  }
  return (
    <div ref={ref} role="group" aria-label={label} tabIndex={-1} className="sec-stage">
      {onSubmit ? <form onSubmit={submit} noValidate className="sec-stack">{children}</form> : <div className="sec-stack">{children}</div>}
    </div>
  )
}
