import { useCallback, useId, useState } from 'react'
import { Trash2 } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { useVaultState } from '@/lib/vault/client'
import EraseAll from './EraseAll'

export default function DangerZone() {
  const id = useId()
  const { hasPin } = useVaultState()
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  return (
    <section id="apagar" className="glass rounded-2xl p-4 sec-section" aria-labelledby={id}>
      <h2 id={id} className="section-title">Apagar tudo</h2>
      <p className="sec-status-text">
        Apaga todos os dados do MAXFinance deste aparelho e volta ao começo. Cópias que você guardou em outros lugares continuam lá.
      </p>
      <button type="button" className="btn-ghost sec-btn-icon sec-wide sec-danger-outline" onClick={() => setOpen(true)}>
        <Trash2 size={16} aria-hidden />Apagar tudo deste aparelho
      </button>
      <Modal open={open} onClose={close} title="Apagar tudo?"><EraseAll askPin={hasPin} onCancel={close} /></Modal>
    </section>
  )
}
