/**
 * Tema e cores. A escolha mora no cofre; só ela (nada financeiro) é copiada
 * para o localStorage, para a tela de bloqueio já abrir com as cores certas.
 */
import { SystemBars, SystemBarsStyle } from '@capacitor/core'
import type { Settings } from './engine/schema'
import { isNativeApp } from './native'
import { PALETTE_COLORS } from './theme-colors'

const KEY = 'maxfinance-aparencia'
type Appearance = Pick<Settings, 'theme' | 'palette'>

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

export function applyAppearance({ theme, palette }: Appearance) {
  const dark = theme === 'dark' || (theme === 'system' && darkQuery().matches)
  const root = document.documentElement
  root.dataset.palette = palette
  root.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', PALETTE_COLORS[palette][dark ? 'dark' : 'light'].bg)
  // No app de celular, relógio e bateria seguem o tema escolhido no app, não o do sistema.
  if (isNativeApp()) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {})
  try {
    localStorage.setItem(KEY, JSON.stringify({ theme, palette }))
  } catch {
    // Sem localStorage o app funciona igual; só pode piscar ao abrir.
  }
}

/** Aplica e acompanha a mudança de claro para escuro do sistema. */
export function followAppearance(appearance: Appearance): () => void {
  applyAppearance(appearance)
  if (appearance.theme !== 'system') return () => {}
  const query = darkQuery()
  const onChange = () => applyAppearance(appearance)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export function clearAppearance() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nada para limpar.
  }
}
