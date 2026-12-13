/// <reference lib="webworker" />
/**
 * Service worker do PWA.
 *
 * Guarda em cache APENAS o casco do app (JS, CSS, fontes, ícones gerados no
 * build) e a página "Você está offline". Dados financeiros NUNCA vão para o
 * cache do service worker: toda chamada a /api vai direto para a rede.
 *
 * No app de celular (user agent com "MAXFinanceApp"), as páginas também ficam
 * guardadas para o app abrir sem internet. As páginas são só o "esqueleto"
 * (HTML estático, sem dados); os dados offline ficam no IndexedDB do app
 * (src/lib/offline), separados por conta e apagados ao sair.
 */
import type { PrecacheEntry, SerwistGlobalConfig, SerwistPlugin } from 'serwist'
import { ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist } from 'serwist'

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
  }
}

declare const self: ServiceWorkerGlobalScope

const IS_NATIVE_APP = self.navigator.userAgent.includes('MAXFinanceApp')

/** Só guarda respostas 200 da própria página (nunca um redirecionamento para o login). */
const onlyCleanPages: SerwistPlugin = {
  cacheWillUpdate: async ({ response }) =>
    response.status === 200 && !response.redirected && response.type === 'basic' ? response : null,
}

const appPages = new NetworkFirst({
  cacheName: 'app-pages',
  networkTimeoutSeconds: 5,
  plugins: [onlyCleanPages, new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 7 * 24 * 60 * 60 })],
})

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    // API (dados do usuário): sempre rede, nunca cache.
    { matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/'), handler: new NetworkOnly() },
    // App de celular: páginas pela rede, com a última cópia guardada para abrir sem internet.
    { matcher: ({ request, sameOrigin }) => IS_NATIVE_APP && sameOrigin && request.mode === 'navigate', handler: appPages },
    // Navegador: páginas sempre pela rede; sem conexão, mostra /offline (fallback abaixo).
    { matcher: ({ request }) => request.mode === 'navigate', handler: new NetworkOnly() },
  ],
  fallbacks: {
    entries: [{ url: '/offline', matcher: ({ request }) => request.destination === 'document' }],
  },
})

serwist.addEventListeners()
