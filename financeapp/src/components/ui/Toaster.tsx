import { X } from 'lucide-react'
import { useUI } from '@/lib/store'

export default function Toaster() {
  const { toasts, dismiss } = useUI()
  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind} animate-slide-up`}>
          <p className="text-sm flex-1">{t.message}</p>
          <button type="button" className="icon-btn icon-btn-sm" onClick={() => dismiss(t.id)} aria-label="Fechar aviso">
            <X size={14} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  )
}
