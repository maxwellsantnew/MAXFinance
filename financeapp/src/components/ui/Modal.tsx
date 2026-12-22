import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useKeyboardSpace } from './keyboard'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'

/** Tab no último campo volta ao primeiro: o foco não escapa para a tela de trás. */
function keepFocusInside(e: KeyboardEvent, panel: HTMLElement | null) {
  // Com uma janela sobre a outra, só a de cima cuida do foco.
  if (!panel || [...document.querySelectorAll('[aria-modal="true"]')].pop() !== panel) return
  const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null && el.tabIndex >= 0)
  if (items.length === 0) return
  const active = document.activeElement
  const edge = e.shiftKey ? items[0] : items[items.length - 1]
  if (active !== edge && panel.contains(active)) return
  e.preventDefault()
  ;(e.shiftKey ? items[items.length - 1] : items[0]).focus()
}

/** Bottom sheet no celular e diálogo centralizado em telas maiores. */
export default function Modal({ open, onClose, title, children, footer }: ModalProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })
  useKeyboardSpace(open, panelRef)

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
      if (e.key === 'Tab') keepFocusInside(e, panelRef.current)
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
  }, [open])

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
