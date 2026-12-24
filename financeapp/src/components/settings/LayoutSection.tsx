import type { Settings } from '@/lib/engine/schema'
import HomeBlocks from './HomeBlocks'
import RadioGroup from './RadioGroup'
import Section from './Section'
import { useSaveSettings } from './useSaveSettings'

const MODES = ['completo', 'simples'] as const
const MODE_INFO: Record<Settings['mode'], { title: string; text: string; bars: number[] }> = {
  completo: { title: 'Completo', text: 'Todos os blocos no Início e a Planilha com gráficos no menu.', bars: [34, 16, 16, 16, 16] },
  simples: { title: 'Simples', text: 'Só o essencial no Início: quanto está livre, contas a pagar e saldos. Sem Planilha no menu.', bars: [48, 26] },
}

export default function LayoutSection({ settings }: { settings: Settings }) {
  const save = useSaveSettings()
  return (
    <Section id="inicio" title="Layout e tela inicial">
      <div>
        <h3 className="set-label">Quanto mostrar</h3>
        <RadioGroup label="Quanto mostrar" value={settings.mode} options={MODES} onChange={(mode) => save({ mode })} className="mode-grid" itemClassName="choice mode">
          {(mode) => {
            const { title, text, bars } = MODE_INFO[mode]
            return (
              <>
                <span className="mode-phone" aria-hidden>{bars.map((height, i) => <span key={i} style={{ height: `${height}%` }} />)}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{title}</span>
                  <span className="block text-xs text-muted mt-0.5 leading-relaxed">{text}</span>
                </span>
              </>
            )
          }}
        </RadioGroup>
        <p className="field-hint">Trocar de modo não apaga nada. Você pode voltar quando quiser.</p>
      </div>
      <HomeBlocks settings={settings} />
    </Section>
  )
}
