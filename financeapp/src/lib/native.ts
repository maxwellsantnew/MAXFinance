import { Capacitor } from '@capacitor/core'
import type { QueryClient } from '@tanstack/react-query'

/**
 * Integração com o app de celular (Capacitor).
 *
 * No navegador tudo aqui é ignorado. Dentro do app Android/iOS, o Capacitor
 * injeta a ponte nativa na página e estas funções ligam o botão "voltar" do
 * Android, escondem a tela de abertura, ligam o modo offline e atualizam os
 * dados ao voltar para o app.
 */
export function isNativeApp(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform()
}

export function nativePlatform(): 'android' | 'ios' | 'web' {
  if (!isNativeApp()) return 'web'
  return Capacitor.getPlatform() === 'ios' ? 'ios' : 'android'
}

interface NativeSetupOptions {
  /** Cliente do React Query: o modo offline guarda e restaura os dados dele. */
  queryClient?: QueryClient
}

/** Liga os recursos nativos. Retorna uma função para desligar (cleanup do useEffect). */
export async function setupNativeApp({ queryClient }: NativeSetupOptions = {}): Promise<() => void> {
  if (!isNativeApp()) return () => {}

  document.documentElement.classList.add('native-app', `native-${nativePlatform()}`)

  const [{ App }, { SplashScreen }, { startOffline }] = await Promise.all([
    import('@capacitor/app'),
    import('@capacitor/splash-screen'),
    import('./offline/setup'),
  ])
  await SplashScreen.hide().catch(() => {})
  const offline = queryClient ? await startOffline(queryClient).catch(() => null) : null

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
    // Ao reabrir: envia o que ficou na fila e recarrega os dados.
    App.addListener('resume', () => {
      void offline?.sync().finally(() => queryClient?.invalidateQueries())
    }),
  ])

  return () => {
    handles.forEach((h) => h.remove())
    offline?.stop()
  }
}
