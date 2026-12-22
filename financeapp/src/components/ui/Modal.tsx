import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
}

/** Bottom sheet no celular e diálogo centralizado em telas maiores. */
export default function Modal({ open, onClose, title, children, footer }: ModalProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    // Foca o primeiro campo do corpo (ou o painel).
    const first = panelRef.current?.querySelector<HTMLElement>(
      '.modal-sheet-body input, .modal-sheet-body select, .modal-sheet-body textarea, .modal-sheet-body button',
    )
    ;(first ?? panelRef.current)?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previouslyFocused?.focus?.()
    }
  }, [open, onClose])

  if (!open || typeof document === 'undefined') return null
  // Portal no <body>: dentro do <main> (z-index 1) a janela ficava atrás da barra de cima e do menu de baixo.
  return createPortal(
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panelRef}
        className="modal-sheet animate-slide-up"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-sheet-header">
          <div className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="text-lg font-bold" style={{ fontFamily: 'var(--font-display)' }}>
              {title}
            </h2>
            <button type="button" onClick={onClose} className="icon-btn" aria-label="Fechar">
              <X size={18} aria-hidden />
            </button>
          </div>
        </div>
        <div className="modal-sheet-body space-y-4">{children}</div>
        {footer && <div className="modal-sheet-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}
