import { useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import Notice from '@/components/security/Notice'
import PinEntry from '@/components/security/PinEntry'
import { todayLocal } from '@/lib/dates'
import { transactionsToCsv } from '@/lib/engine/importers'
import { shareTextFile } from '@/lib/share-file'
import { useUI } from '@/lib/store'
import { getVault, useVaultState } from '@/lib/vault/client'

type Step = 'warn' | 'pin' | 'ready'

/** Planilha com todos os lançamentos. Sai sem criptografia: avisa e confere o PIN antes. */
export default function ExportCsv({ onClose }: { onClose: () => void }) {
  const { data, hasPin } = useVaultState()
  const toast = useUI((s) => s.toast)
  const [step, setStep] = useState<Step>('warn')
  const count = data?.transactions.length ?? 0

  // Direto do toque no botão: depois do PIN o iPhone já não aceitaria abrir a folha de compartilhar.
  const deliver = async () => {
    if (!data) return
    try {
      const outcome = await shareTextFile({ name: `maxfinance-lancamentos-${todayLocal()}.csv`, text: transactionsToCsv(data), type: 'text/csv' })
      if (outcome === 'cancelled') return
      toast(outcome === 'downloaded' ? 'Planilha baixada.' : 'Planilha entregue.')
      onClose()
    } catch {
      toast('Não foi possível criar o arquivo. Verifique se há espaço livre e tente de novo.', 'error')
    }
  }

  if (count === 0) return <p className="text-sm text-soft">Ainda não há lançamentos para exportar.</p>
  if (step === 'pin') {
    return (
      <div className="space-y-4">
        <p className="text-sm text-soft text-center">Digite seu PIN para liberar a planilha.</p>
        <PinEntry guarded submitLabel="Continuar" onSubmit={async (pin) => { await getVault().confirmPin(pin); setStep('ready') }} />
      </div>
    )
  }
  const ready = step === 'ready' || !hasPin
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="row-icon" aria-hidden><FileSpreadsheet size={20} /></span>
        <p className="text-sm text-soft">
          {step === 'ready' ? 'Planilha pronta com' : 'Uma planilha com'} <strong style={{ color: 'var(--text-primary)' }}>{count === 1 ? '1 lançamento' : `${count} lançamentos`}</strong>. Abre no Excel, no Google Planilhas e no Numbers.
        </p>
      </div>
      <Notice kind="warning">
        <strong>Este arquivo não é protegido.</strong> Quem abrir vê seus gastos. Guarde em um lugar só seu e apague quando não precisar mais. Para guardar seus dados com senha, use a Cópia de segurança.
      </Notice>
      <button type="button" className="btn-primary w-full" onClick={ready ? deliver : () => setStep('pin')}>{ready ? 'Salvar planilha' : 'Continuar com o PIN'}</button>
    </div>
  )
}
