/** App instalado pelo navegador: funcionamento sem internet e atualizações. */
import { useSyncExternalStore } from 'react'
import { isNativeApp } from './native'

interface PwaState {
  /** Todos os arquivos já estão no aparelho: abre sem internet. */
  offlineReady: boolean
  /** Há uma versão nova baixada, esperando a pessoa aceitar. */
  updateReady: boolean
}

let state: PwaState = { offlineReady: false, updateReady: false }
let registration: ServiceWorkerRegistration | null = null
const listeners = new Set<() => void>()
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export function registerPwa() {
  if (process.env.NODE_ENV !== 'production' || isNativeApp() || !('serviceWorker' in navigator)) return
  const hadController = !!navigator.serviceWorker.controller
  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Na primeira instalação não recarrega; depois, só quando a pessoa aceitou atualizar.
    if (!hadController || reloading) return
    reloading = true
    window.location.reload()
  })
  navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      registration = reg
      const check = () => set({ offlineReady: !!reg.active, updateReady: !!reg.waiting && !!navigator.serviceWorker.controller })
      const watch = (worker: ServiceWorker | null) => worker?.addEventListener('statechange', check)
      watch(reg.installing)
      reg.addEventListener('updatefound', () => watch(reg.installing))
      check()
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {})
      })
    })
    .catch(() => {})
}

export const applyUpdate = () => registration?.waiting?.postMessage('ATUALIZAR')

const INITIAL = state
export const usePwa = (): PwaState =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => state, () => INITIAL)

/** Aberto pelo ícone da Tela de Início (ou como app instalado no computador). */
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

/** iPhone ou iPad no navegador. O iPad se apresenta como Mac, mas tem tela de toque. */
export const isIosBrowser = () =>
  !isNativeApp() && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))
