import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import VaultRing from '@/components/security/VaultRing'

interface Props {
  title: string
  lead?: ReactNode
  /** Passo atual e total. O anel da marca vai fechando; sem passo nem volta, aparece fechado. */
  step?: { now: number; total: number }
  onBack?: () => void
  children?: ReactNode
  /** Botões do fim da tela. */
  actions?: ReactNode
  /** Com formulário: Enter e o "Ir" do teclado do celular avançam. */
  onSubmit?: () => void
}

/** Moldura das telas de entrada: voltar, passo, título, conteúdo e botões. */
export default function GateStep({ title, lead, step, onBack, children, actions, onSubmit }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit?.()
  }
  const content = (
    <>
      <div className="gate-body">
        <div className="gate-heading">
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
          {lead && <p className="sec-lead">{lead}</p>}
        </div>
        {children}
      </div>
      {actions && <div className="gate-actions">{actions}</div>}
    </>
  )
  return (
    <main className="gate-flow">
      <div className="gate-panel">
        <header className="gate-top">
          {onBack
            ? <button type="button" className="icon-btn" onClick={onBack} aria-label="Voltar"><ArrowLeft size={18} aria-hidden /></button>
            : <VaultRing size={40} />}
          {step && (
            <p className="gate-progress">
              <span>Passo {step.now} de {step.total}</span>
              <VaultRing size={32} value={step.now / step.total} />
            </p>
          )}
        </header>
        {onSubmit ? <form className="gate-form" onSubmit={submit} noValidate>{content}</form> : <div className="gate-form">{content}</div>}
      </div>
    </main>
  )
}
