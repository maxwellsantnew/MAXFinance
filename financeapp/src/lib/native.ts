import { Capacitor } from '@capacitor/core'

/**
 * Integração com o app de celular (Capacitor).
 *
 * No navegador tudo aqui é ignorado. Dentro do app Android/iOS, liga o botão
 * "voltar" do Android, a tela de abertura e a proteção de tela.
 */
export function isNativeApp(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform()
}

export function nativePlatform(): 'android' | 'ios' | 'web' {
  if (!isNativeApp()) return 'web'
  return Capacitor.getPlatform() === 'ios' ? 'ios' : 'android'
}

/** Liga os recursos nativos. Retorna uma função para desligar (cleanup do useEffect). */
export async function setupNativeApp(): Promise<() => void> {
  if (!isNativeApp()) return () => {}

  document.documentElement.classList.add('native-app', `native-${nativePlatform()}`)

  const [{ App }, { SplashScreen }, { PrivacyScreen }] = await Promise.all([
    import('@capacitor/app'),
    import('@capacitor/splash-screen'),
    import('@capacitor/privacy-screen'),
  ])
  await SplashScreen.hide().catch(() => {})
  // Esconde os valores na lista de apps abertos.
  await PrivacyScreen.enable().catch(() => {})

  const back = await App.addListener('backButton', ({ canGoBack }) => {
    // Com um modal aberto, "voltar" fecha o modal (o Modal já fecha com Escape).
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      return
    }
    if (canGoBack) window.history.back()
    else App.exitApp()
  })
  return () => { void back.remove() }
}
