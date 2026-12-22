import { useEffect, useState } from 'react'
import { Check, Moon, Sun, SunMoon } from 'lucide-react'
import { PALETTES, THEMES, type Settings } from '@/lib/engine/schema'
import { PALETTE_COLORS } from '@/lib/theme-colors'
import RadioGroup from './RadioGroup'
import Section from './Section'
import { useSaveSettings } from './useSaveSettings'

const THEME_INFO = {
  system: { label: 'Automático', icon: SunMoon },
  light: { label: 'Claro', icon: Sun },
  dark: { label: 'Escuro', icon: Moon },
}

/** O app está escuro agora? Acompanha o sistema quando o tema é automático. */
function useDark(theme: Settings['theme']) {
  const [system, setSystem] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystem(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return theme === 'dark' || (theme === 'system' && system)
}

/** Miniatura de uma tela com as cores da paleta. */
function Swatch({ palette, dark, checked }: { palette: Settings['palette']; dark: boolean; checked: boolean }) {
  const { bg, card, accent, text } = PALETTE_COLORS[palette][dark ? 'dark' : 'light']
  return (
    <span className="swatch" style={{ background: bg }} aria-hidden>
      <span className="swatch-card" style={{ background: card }}>
        <span style={{ width: '70%', background: text }} />
        <span style={{ width: '45%', background: text, opacity: 0.45 }} />
      </span>
      <span className="swatch-accent" style={{ background: accent, color: bg }}>{checked && <Check size={14} strokeWidth={3} />}</span>
    </span>
  )
}

export default function AppearanceSection({ settings }: { settings: Settings }) {
  const save = useSaveSettings()
  const dark = useDark(settings.theme)
  return (
    <Section id="aparencia" title="Aparência">
      <div>
        <h3 className="set-label">Tema</h3>
        <RadioGroup label="Tema" value={settings.theme} options={THEMES} onChange={(theme) => save({ theme })}>
          {(theme) => {
            const { label, icon: Icon } = THEME_INFO[theme]
            return <><Icon size={18} aria-hidden /><span>{label}</span></>
          }}
        </RadioGroup>
        {settings.theme === 'system' && <p className="field-hint">Segue o tema do seu aparelho.</p>}
      </div>
      <div>
        <h3 className="set-label">Cores</h3>
        <RadioGroup label="Cores" value={settings.palette} options={PALETTES} onChange={(palette) => save({ palette })} className="palette-grid" itemClassName="palette">
          {(palette, checked) => (
            <>
              <Swatch palette={palette} dark={dark} checked={checked} />
              <span className="palette-name">{PALETTE_COLORS[palette].label}</span>
            </>
          )}
        </RadioGroup>
      </div>
    </Section>
  )
}
