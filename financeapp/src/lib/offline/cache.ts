/**
 * Modo offline do app de celular: guarda no aparelho a última cópia dos dados
 * já vistos (React Query), para as telas abrirem sem internet.
 *
 * Regras de segurança (LGPD):
 * - só liga dentro do app nativo, nunca no navegador (um PC compartilhado não
 *   fica com dados financeiros);
 * - a cópia pertence a uma conta: se outra pessoa entrar, tudo é apagado;
 * - a cópia expira em 7 dias e é apagada ao sair da conta.
 */
import type { QueryClient } from '@tanstack/react-query'
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { persistQueryClient } from '@tanstack/react-query-persist-client'
import { idb } from './idb'
import { clearOutbox } from './outbox'

export const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000
const CACHE_KEY = 'query-cache'
const OWNER_KEY = 'owner'

/** Telas que podem ser abertas sem internet. O FinBot (IA) fica de fora. */
const PERSISTED_ROOTS = new Set(['session', 'accounts', 'cards', 'month', 'transactions', 'recurring-bills', 'recurring-incomes', 'analytics'])

export function shouldPersistQuery(queryKey: readonly unknown[], status: string): boolean {
  return status === 'success' && typeof queryKey[0] === 'string' && PERSISTED_ROOTS.has(queryKey[0])
}

const persister = createAsyncStoragePersister({
  storage: {
    getItem: (key) => idb.get<string>(key).then((v) => v ?? null),
    setItem: (key, value: string) => idb.set(key, value),
    removeItem: (key) => idb.del(key),
  },
  key: CACHE_KEY,
  throttleTime: 2000,
})

/** Liga a gravação da cópia local. Retorna a função que desliga. */
export function startOfflineCache(queryClient: QueryClient): { stop: () => void; restored: Promise<void> } {
  const [stop, restored] = persistQueryClient({
    queryClient,
    persister,
    maxAge: CACHE_MAX_AGE,
    dehydrateOptions: {
      shouldDehydrateQuery: (q) => shouldPersistQuery(q.queryKey, q.state.status),
      shouldDehydrateMutation: () => false,
    },
  })
  return { stop, restored }
}

/**
 * Garante que a cópia local é da conta que está logada. Se for de outra conta
 * (ou não tiver dono), apaga tudo antes de continuar.
 */
export async function ensureCacheOwner(userId: string, queryClient: QueryClient): Promise<boolean> {
  const owner = await idb.get<string>(OWNER_KEY)
  if (owner === userId) return false
  if (owner) {
    await clearOfflineData()
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
  }
  await idb.set(OWNER_KEY, userId)
  return Boolean(owner)
}

/** Apaga tudo que o modo offline guardou neste aparelho (cópia e fila). */
export async function clearOfflineData() {
  await clearOutbox().catch(() => {})
  await idb.clear().catch(() => {})
}

/**
 * Ao sair da conta: tenta enviar o que ficou na fila e depois apaga tudo que o
 * modo offline guardou neste aparelho. Seguro de chamar no navegador (não faz nada de mais).
 */
export async function wipeOfflineDataOnLogout(userId?: string) {
  if (userId) {
    const { flushOutbox } = await import('./outbox')
    await flushOutbox(userId).catch(() => {})
  }
  await clearOfflineData()
}
