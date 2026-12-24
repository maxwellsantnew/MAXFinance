import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react'

const ICONS = { info: Info, ok: CircleCheck, warning: TriangleAlert, error: CircleAlert }

/** Aviso curto com ícone e texto. Erros são lidos na hora pelo leitor de tela. */
export default function Notice({ kind = 'info', children }: { kind?: keyof typeof ICONS; children: ReactNode }) {
  const Icon = ICONS[kind]
  return (
    <div className={`sec-notice sec-notice-${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      <Icon size={18} aria-hidden />
      <div>{children}</div>
    </div>
  )
}
