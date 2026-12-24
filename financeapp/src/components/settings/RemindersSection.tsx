import { useEffect, useId, useState } from 'react'
import { BellRing } from 'lucide-react'
import Notice from '@/components/security/Notice'
import Field from '@/components/ui/Field'
import type { Settings } from '@/lib/engine/schema'
import { canSchedule, remindersAllowed } from '@/lib/reminders'
import Section from './Section'
import Switch from './Switch'
import { useSaveSettings } from './useSaveSettings'

const DAYS = [0, 1, 2, 3, 5, 7]
const dayLabel = (n: number) => (n === 0 ? 'No dia do vencimento' : n === 1 ? '1 dia antes' : `${n} dias antes`)

/** No navegador não há como avisar com o app fechado: explica o que existe. */
function InsideApp() {
  return (
    <div className="flex gap-3">
      <BellRing size={20} aria-hidden className="flex-shrink-0 text-accent mt-0.5" />
      <div className="space-y-2 text-sm text-soft leading-relaxed">
        <p><strong style={{ color: 'var(--text-primary)' }}>Aqui, os avisos aparecem quando você abre o app.</strong> O que vai vencer fica no bloco “Contas a pagar” do Início. Se algo atrasar, um sino aparece no topo da tela.</p>
        <p>Com o app fechado, o aparelho só entregaria um aviso se um servidor soubesse das suas contas. O MAXFinance não tem servidor, então ninguém sabe. Se quiser um alarme, crie um no calendário do aparelho.</p>
      </div>
    </div>
  )
}

export default function RemindersSection({ settings }: { settings: Settings }) {
  const id = useId()
  const save = useSaveSettings()
  const { reminders } = settings
  const [native, setNative] = useState(false)
  /** O sistema está barrando os avisos. */
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    setNative(canSchedule())
    if (canSchedule() && reminders.enabled) remindersAllowed().then((ok) => setBlocked(!ok))
  }, [reminders.enabled])

  if (!native) return <Section id="lembretes" title="Lembretes"><InsideApp /></Section>

  const toggle = async (enabled: boolean) => {
    // Só liga se o sistema deixar: nada de chave ligada que não avisa.
    if (enabled && !(await remindersAllowed(true))) return setBlocked(true)
    setBlocked(false)
    await save({ reminders: { ...reminders, enabled } })
  }

  return (
    <Section id="lembretes" title="Lembretes">
      <Switch checked={reminders.enabled} onChange={toggle}>
        <span className="block text-sm font-medium">Avisar antes de uma conta vencer</span>
        <span className="block text-xs text-muted">O aviso não mostra valor nem nome de conta</span>
      </Switch>
      {blocked && <Notice kind="warning">As notificações do MAXFinance estão desligadas no aparelho. Abra os Ajustes do sistema, procure MAXFinance e ligue as notificações.</Notice>}
      {reminders.enabled && (
        <div className="pair-grid">
          <Field label="Quando" htmlFor={`${id}-dias`}>
            <select id={`${id}-dias`} className="fin-select" value={reminders.days_before} onChange={(e) => save({ reminders: { ...reminders, days_before: Number(e.target.value) } })}>
              {[...new Set([...DAYS, reminders.days_before])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{dayLabel(n)}</option>)}
            </select>
          </Field>
          <Field label="A que horas" htmlFor={`${id}-hora`}>
            <select id={`${id}-hora`} className="fin-select" value={reminders.hour} onChange={(e) => save({ reminders: { ...reminders, hour: Number(e.target.value) } })}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
            </select>
          </Field>
        </div>
      )}
    </Section>
  )
}
