import { Capacitor } from '@capacitor/core'

/**
 * Integração com o app de celular (Capacitor).
 *
 * No navegador tudo aqui é ignorado. Dentro do app Android/iOS, o Capacitor
 * injeta a ponte nativa na página e estas funções ligam o botão "voltar" do
 * Android, escondem a tela de abertura e atualizam os dados ao voltar para o app.
 */
export function isNativeApp(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform()
}

export function nativePlatform(): 'android' | 'ios' | 'web' {
  if (!isNativeApp()) return 'web'
  return Capacitor.getPlatform() === 'ios' ? 'ios' : 'android'
}

interface NativeSetupOptions {
  /** Chamado quando o app volta para a frente (ex.: recarregar os dados do mês). */
  onResume?: () => void
}

/** Liga os recursos nativos. Retorna uma função para desligar (cleanup do useEffect). */
export async function setupNativeApp({ onResume }: NativeSetupOptions = {}): Promise<() => void> {
  if (!isNativeApp()) return () => {}

  document.documentElement.classList.add('native-app', `native-${nativePlatform()}`)

  const [{ App }, { SplashScreen }] = await Promise.all([import('@capacitor/app'), import('@capacitor/splash-screen')])

  const handles = await Promise.all([
    // Android: "voltar" navega no histórico do app; na primeira tela, fecha o app.
    App.addListener('backButton', ({ canGoBack }) => {
      // Com um modal aberto, "voltar" fecha o modal (o Modal já fecha com Escape).
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        return
      }
      if (canGoBack) window.history.back()
      else App.exitApp()
    }),
    App.addListener('resume', () => onResume?.()),
  ])

  await SplashScreen.hide().catch(() => {})

  return () => {
    handles.forEach((h) => h.remove())
  }
}
