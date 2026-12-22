import { useEffect } from 'react'
import BackupSettings from '@/components/security/BackupSettings'
import DangerZone from '@/components/security/DangerZone'
import SecuritySettings from '@/components/security/SecuritySettings'
import { useSettings } from '@/lib/queries'
import AboutSection from './AboutSection'
import AppearanceSection from './AppearanceSection'
import DataSection from './DataSection'
import LayoutSection from './LayoutSection'
import NameSection from './NameSection'
import RemindersSection from './RemindersSection'

const INDEX = [
  ['nome', 'Nome'], ['aparencia', 'Aparência'], ['inicio', 'Tela inicial'], ['lembretes', 'Lembretes'], ['seguranca', 'Segurança'],
  ['copia', 'Cópia'], ['dados', 'Seus dados'], ['sobre', 'Sobre'], ['apagar', 'Apagar tudo'],
] as const

export default function SettingsView() {
  const settings = useSettings().data
  const ready = !!settings

  // A página só existe depois de o cofre abrir, então o navegador não acha a âncora sozinho.
  useEffect(() => {
    if (ready && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
  }, [ready])

  if (!settings) return null
  return (
    <div className="page settings-view">
      <h1 className="text-xl font-bold">Configurações</h1>
      <div className="settings-layout">
        <nav className="settings-index" aria-label="Partes desta página">
          {INDEX.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
        </nav>
        <div className="settings-sections">
          <NameSection />
          <AppearanceSection settings={settings} />
          <LayoutSection settings={settings} />
          <RemindersSection settings={settings} />
          <SecuritySettings />
          <BackupSettings />
          <DataSection />
          <AboutSection />
          <DangerZone />
        </div>
      </div>
    </div>
  )
}
