/// <reference lib="webworker" />
/**
 * Service worker do PWA.
 *
 * Guarda em cache APENAS o casco do app (JS, CSS, fontes, ícones gerados no
 * build) e a página "Você está offline". Dados financeiros NUNCA vão para o
 * cache: toda chamada a /api e toda navegação vão direto para a rede.
 */
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist'
import { NetworkOnly, Serwist } from 'serwist'

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
  }
}

declare const self: ServiceWorkerGlobalScope

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    // API (dados do usuário): sempre rede, nunca cache.
    { matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/'), handler: new NetworkOnly() },
    // Páginas: sempre rede; sem conexão, mostra /offline (fallback abaixo).
    { matcher: ({ request }) => request.mode === 'navigate', handler: new NetworkOnly() },
  ],
  fallbacks: {
    entries: [{ url: '/offline', matcher: ({ request }) => request.destination === 'document' }],
  },
})

serwist.addEventListeners()
