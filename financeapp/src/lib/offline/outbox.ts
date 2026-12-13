/**
 * Fila de lançamentos feitos sem internet (modo offline do app de celular).
 *
 * Cada item guarda o id do usuário que o criou: a fila só é enviada para a
 * mesma conta. Ao voltar a conexão, os itens são enviados em ordem para
 * POST /api/transactions. Um item recusado pelo servidor (dado inválido) sai
 * da fila e é avisado; erro de rede mantém o item para a próxima tentativa.
 */
import { create } from 'zustand'
import { ApiError, api } from '@/lib/api/client'
import type { TransactionCreateInput } from '@/lib/validation'
import { idb } from './idb'

const KEY = 'outbox'

export interface OutboxItem {
  id: string
  userId: string
  input: TransactionCreateInput
  createdAt: string
}

export interface FlushResult {
  sent: number
  rejected: OutboxItem[]
  remaining: number
}

/** Quantos lançamentos ainda esperam internet (para o aviso na tela). */
export const useOutboxCount = create<{ count: number; set: (n: number) => void }>()((set) => ({
  count: 0,
  set: (count) => set({ count }),
}))

async function read(): Promise<OutboxItem[]> {
  return (await idb.get<OutboxItem[]>(KEY)) ?? []
}

async function write(items: OutboxItem[]) {
  if (items.length) await idb.set(KEY, items)
  else await idb.del(KEY)
  useOutboxCount.getState().set(items.length)
}

function newId() {
  return `pendente-${typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Date.now()}`
}

export async function enqueue(userId: string, input: TransactionCreateInput): Promise<OutboxItem> {
  const item: OutboxItem = { id: newId(), userId, input, createdAt: new Date().toISOString() }
  await write([...(await read()), item])
  return item
}

export async function pendingItems(userId?: string): Promise<OutboxItem[]> {
  const items = await read()
  return userId ? items.filter((i) => i.userId === userId) : items
}

export async function refreshOutboxCount(userId?: string) {
  useOutboxCount.getState().set((await pendingItems(userId)).length)
}

let flushing: Promise<FlushResult> | null = null

/** Envia a fila da conta `userId`. Chamadas simultâneas compartilham o mesmo envio. */
export function flushOutbox(userId: string, send = (input: TransactionCreateInput) => api('/api/transactions', { method: 'POST', body: input, noRedirect: true })): Promise<FlushResult> {
  if (!flushing) {
    flushing = (async () => {
      const all = await read()
      const mine = all.filter((i) => i.userId === userId)
      const others = all.filter((i) => i.userId !== userId)
      let sent = 0
      const rejected: OutboxItem[] = []
      const keep: OutboxItem[] = []
      for (let i = 0; i < mine.length; i++) {
        const item = mine[i]
        try {
          await send(item.input)
          sent++
          // Grava o progresso a cada envio: se o app fechar no meio, nada é enviado duas vezes.
          await write([...others, ...mine.slice(i + 1), ...keep])
        } catch (e) {
          if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 408 && e.status !== 429) {
            rejected.push(item)
            await write([...others, ...mine.slice(i + 1), ...keep])
          } else {
            // Sem rede, sessão expirada ou erro no servidor: para e tenta depois, na mesma ordem.
            keep.push(...mine.slice(i))
            break
          }
        }
      }
      await write([...others, ...keep])
      return { sent, rejected, remaining: keep.length }
    })().finally(() => {
      flushing = null
    })
  }
  return flushing
}

export async function clearOutbox() {
  await write([])
}
