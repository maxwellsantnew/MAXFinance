/**
 * Onde o cofre é gravado.
 *
 * Cada gravação é uma "geração" nova e completa. A anterior só é apagada depois
 * que a nova foi gravada e relida. Se faltar bateria no meio, sobra a anterior.
 *
 *  - Navegador e app instalado pela tela de início: IndexedDB.
 *  - App Android/iOS: arquivo na pasta privada do app, fora do backup da nuvem.
 */
import type { GuardState } from './pin'
import { EMPTY_GUARD } from './pin'
import { VaultError } from './errors'

export interface GenerationStore {
  /** Números das gerações guardadas, da mais nova para a mais antiga. */
  list(): Promise<number[]>
  read(seq: number): Promise<string | null>
  /** Grava `seq` só se `expectedLatest` ainda for a mais nova; senão, erro `conflict`. */
  commit(seq: number, text: string, expectedLatest: number | null): Promise<void>
  remove(seqs: number[]): Promise<void>
}

/** Segredos ligados ao aparelho, guardados fora do arquivo do cofre. */
export interface DeviceStore {
  /** Chave deste aparelho (HMAC, não exportável). `null` se não existir. */
  getDeviceKey(): Promise<CryptoKey | null>
  /** Devolve a chave deste aparelho e cria uma se não houver. Nunca troca a que existe: o cofre atual depende dela. */
  ensureDeviceKey(): Promise<CryptoKey>
  removeDeviceKey(): Promise<void>
  getGuard(): Promise<GuardState>
  /** Lê, muda e grava de uma vez só: duas janelas não contam a mesma tentativa. */
  updateGuard(change: (state: GuardState) => GuardState): Promise<GuardState>
}

export function parseGuard(value: unknown): GuardState {
  const v = value as Partial<GuardState> | null | undefined
  const ok = v && [v.fails, v.until, v.last].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)
  return ok ? (v as GuardState) : EMPTY_GUARD
}

// IndexedDB -------------------------------------------------------------------------
const DB_NAME = 'maxfinance-cofre'
const GENERATIONS = 'generations'
const DEVICE = 'device'

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('transação cancelada'))
    tx.onerror = () => reject(tx.error)
  })
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new VaultError('unsupported'))
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore(GENERATIONS)
      req.result.createObjectStore(DEVICE)
    }
    req.onsuccess = () => {
      // O navegador pode fechar a conexão (iOS faz isso em segundo plano): reabre na próxima vez.
      req.result.onclose = () => { dbPromise = null }
      req.result.onversionchange = () => { req.result.close(); dbPromise = null }
      resolve(req.result)
    }
    req.onerror = () => { dbPromise = null; reject(req.error) }
    req.onblocked = () => { dbPromise = null; reject(new VaultError('conflict')) }
  })
  return dbPromise
}

/** Fecha a conexão (usado nos testes). */
export async function closeDb() {
  const db = await dbPromise?.catch(() => null)
  db?.close()
  dbPromise = null
}

async function transact<T>(
  stores: string | string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => Promise<T>,
  retry = true,
): Promise<T> {
  const db = await openDb()
  let tx: IDBTransaction
  try {
    // 'strict': só confirma depois que os dados foram de fato para o disco.
    tx = db.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined)
  } catch (e) {
    // Conexão morta depois de muito tempo em segundo plano: reabre uma vez.
    dbPromise = null
    if (retry) return transact(stores, mode, run, false)
    throw e
  }
  const finished = done(tx)
  finished.catch(() => {})
  try {
    const result = await run(tx)
    await finished
    return result
  } catch (e) {
    try { tx.abort() } catch { /* já encerrada */ }
    throw e
  }
}

export class IndexedDbGenerations implements GenerationStore {
  async list() {
    const keys = await transact(GENERATIONS, 'readonly', (tx) => request(tx.objectStore(GENERATIONS).getAllKeys()))
    return (keys as number[]).sort((a, b) => b - a)
  }

  async read(seq: number) {
    const value = await transact(GENERATIONS, 'readonly', (tx) => request(tx.objectStore(GENERATIONS).get(seq)))
    return typeof value === 'string' ? value : null
  }

  async commit(seq: number, text: string, expectedLatest: number | null) {
    await transact(GENERATIONS, 'readwrite', async (tx) => {
      const store = tx.objectStore(GENERATIONS)
      const keys = (await request(store.getAllKeys())) as number[]
      const latest = keys.length > 0 ? Math.max(...keys) : null
      if (latest !== expectedLatest) throw new VaultError('conflict')
      await request(store.add(text, seq))
    })
  }

  async remove(seqs: number[]) {
    if (seqs.length === 0) return
    await transact(GENERATIONS, 'readwrite', async (tx) => {
      await Promise.all(seqs.map((s) => request(tx.objectStore(GENERATIONS).delete(s))))
    })
  }
}

export class IndexedDbDevice implements DeviceStore {
  private get(key: string) {
    return transact(DEVICE, 'readonly', (tx) => request(tx.objectStore(DEVICE).get(key)))
  }

  async getDeviceKey() {
    const key = await this.get('key')
    return key instanceof CryptoKey ? key : null
  }

  async ensureDeviceKey() {
    // `false`: o navegador usa a chave, mas nunca devolve os bytes dela.
    const fresh = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign'])
    return transact(DEVICE, 'readwrite', async (tx) => {
      const store = tx.objectStore(DEVICE)
      const existing: unknown = await request(store.get('key'))
      if (existing instanceof CryptoKey) return existing
      await request(store.put(fresh, 'key'))
      return fresh
    })
  }

  async removeDeviceKey() {
    await transact(DEVICE, 'readwrite', (tx) => request(tx.objectStore(DEVICE).delete('key')))
  }

  async getGuard() {
    return parseGuard(await this.get('guard'))
  }

  updateGuard(change: (state: GuardState) => GuardState) {
    return transact(DEVICE, 'readwrite', async (tx) => {
      const store = tx.objectStore(DEVICE)
      const next = change(parseGuard(await request(store.get('guard'))))
      await request(store.put(next, 'guard'))
      return next
    })
  }
}
