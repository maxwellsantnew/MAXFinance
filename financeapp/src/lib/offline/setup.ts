/**
 * Liga o modo offline dentro do app de celular:
 * 1. confere a sessão (com internet) e garante que a cópia local é dessa conta;
 * 2. restaura a cópia local e passa a gravá-la;
 * 3. envia a fila de lançamentos sempre que a internet volta ou o app reabre.
 */
import type { QueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api/client'
import { invalidateFinance, qk } from '@/lib/queries'
import { useUI } from '@/lib/store'
import type { SessionInfo } from '@/lib/types'
import { ensureCacheOwner, startOfflineCache } from './cache'
import { idb } from './idb'
import { flushOutbox, refreshOutboxCount } from './outbox'

type Session = SessionInfo & { mfaPending: boolean }

export interface OfflineHandle {
  /** Envia a fila agora (ex.: ao reabrir o app). */
  sync: () => Promise<void>
  stop: () => void
}

async function currentUserId(queryClient: QueryClient): Promise<string | null> {
  const cached = queryClient.getQueryData<Session>(qk.session)?.user.id
  if (cached) return cached
  return (await idb.get<string>('owner').catch(() => undefined)) ?? null
}

export async function startOffline(queryClient: QueryClient): Promise<OfflineHandle> {
  let verifiedUser: string | null = null
  try {
    const session = await queryClient.fetchQuery({
      queryKey: qk.session,
      queryFn: () => api<Session>('/api/auth/session', { noRedirect: true }),
      staleTime: 0,
    })
    if (!session.mfaPending) verifiedUser = session.user.id
  } catch (e) {
    // Sem rede: segue com a cópia da última conta que usou o app.
    // Qualquer outro erro (ex.: 401, não logado): não mostra dados guardados.
    if (!(e instanceof TypeError)) return { sync: async () => {}, stop: () => {} }
  }

  if (verifiedUser) await ensureCacheOwner(verifiedUser, queryClient)
  const cache = startOfflineCache(queryClient)
  await cache.restored.catch(() => {})
  await refreshOutboxCount((await currentUserId(queryClient)) ?? undefined)

  const sync = async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    const userId = verifiedUser ?? (await currentUserId(queryClient))
    if (!userId) return
    const result = await flushOutbox(userId).catch(() => null)
    if (!result) return
    const { toast } = useUI.getState()
    if (result.sent) toast(`${result.sent} lançamento(s) feito(s) sem internet enviado(s).`, 'success')
    if (result.rejected.length) {
      toast(`${result.rejected.length} lançamento(s) feito(s) offline foram recusados pelo servidor. Registre de novo.`, 'error')
    }
    if (result.sent || result.rejected.length) invalidateFinance(queryClient)
  }

  const onOnline = () => void sync()
  window.addEventListener('online', onOnline)
  void sync()

  return {
    sync,
    stop: () => {
      window.removeEventListener('online', onOnline)
      cache.stop()
    },
  }
}
