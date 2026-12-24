/* MAXFinance: guarda todos os arquivos do app no aparelho para abrir sem internet. */
const VERSION = '__VERSION__'
const FILES = __FILES__
const PREFIX = 'maxfinance-'
const CACHE = PREFIX + VERSION

/** Baixa o que faltar. `integrity`: se um arquivo não for exatamente o publicado, tudo falha. */
async function download() {
  const cache = await caches.open(CACHE)
  await Promise.all(
    FILES.map(async ([url, integrity]) => {
      if (await cache.match(url)) return
      const response = await fetch(url, { cache: 'reload', credentials: 'omit', integrity })
      if (!response.ok || response.redirected) throw new Error(url)
      await cache.put(url, response)
    }),
  )
}

self.addEventListener('install', (event) => event.waitUntil(download()))

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'ATUALIZAR') self.skipWaiting()
  // O sistema apagou os arquivos guardados, mas não o app: baixa de novo.
  if (event.data === 'CONSERTAR') event.waitUntil(download().catch(() => {}))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  event.respondWith(answer(request, url))
})

async function answer(request, url) {
  const cache = await caches.open(CACHE)
  if (request.mode === 'navigate') {
    const path = url.pathname.replace(/\.html$/, '').replace(/(.)\/+$/, '$1')
    return (await cache.match(path)) || (await cache.match('/404')) || fetch(request)
  }
  return (await cache.match(url.pathname)) || fetch(request)
}
