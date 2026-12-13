import 'fake-indexeddb/auto'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { clearOfflineData, ensureCacheOwner, shouldPersistQuery } from '../offline/cache'
import { __resetIdbForTests, idb } from '../offline/idb'
import { enqueue, flushOutbox, pendingItems, useOutboxCount } from '../offline/outbox'
import type { TransactionCreateInput } from '../validation'

const input = (amount: number): TransactionCreateInput =>
  ({ type: 'expense', amount_cents: amount, description: `gasto ${amount}`, category: 'outros', occurred_on: '2026-12-13' }) as TransactionCreateInput

beforeEach(async () => {
  await clearOfflineData()
})
afterEach(async () => {
  await __resetIdbForTests()
})

describe('fila offline', () => {
  it('guarda os lançamentos por conta e conta quantos faltam', async () => {
    await enqueue('ana', input(100))
    await enqueue('ana', input(200))
    await enqueue('bia', input(300))
    expect((await pendingItems('ana')).map((i) => i.input.amount_cents)).toEqual([100, 200])
    expect(await pendingItems('bia')).toHaveLength(1)
    expect(useOutboxCount.getState().count).toBe(3)
  })

  it('envia em ordem só os da conta logada', async () => {
    await enqueue('ana', input(100))
    await enqueue('bia', input(300))
    await enqueue('ana', input(200))
    const sent: number[] = []
    const result = await flushOutbox('ana', async (i) => void sent.push(i.amount_cents))
    expect(sent).toEqual([100, 200])
    expect(result).toEqual({ sent: 2, rejected: [], remaining: 0 })
    expect((await pendingItems()).map((i) => i.userId)).toEqual(['bia'])
  })

  it('sem rede, para e mantém o restante na mesma ordem', async () => {
    await enqueue('ana', input(100))
    await enqueue('ana', input(200))
    await enqueue('ana', input(300))
    let calls = 0
    const result = await flushOutbox('ana', async () => {
      calls++
      if (calls === 2) throw new TypeError('Failed to fetch')
    })
    expect(result.sent).toBe(1)
    expect(result.remaining).toBe(2)
    expect((await pendingItems('ana')).map((i) => i.input.amount_cents)).toEqual([200, 300])
  })

  it('tira da fila o que o servidor recusar (dado inválido) e segue', async () => {
    await enqueue('ana', input(100))
    await enqueue('ana', input(200))
    const result = await flushOutbox('ana', async (i) => {
      if (i.amount_cents === 100) throw new ApiError(422, 'validation', 'inválido')
    })
    expect(result.sent).toBe(1)
    expect(result.rejected.map((i) => i.input.amount_cents)).toEqual([100])
    expect(await pendingItems('ana')).toHaveLength(0)
  })

  it('sessão expirada (401) não apaga a fila', async () => {
    await enqueue('ana', input(100))
    const result = await flushOutbox('ana', async () => {
      throw new ApiError(401, 'unauthorized', 'faça login')
    })
    expect(result.remaining).toBe(1)
    expect(await pendingItems('ana')).toHaveLength(1)
  })
})

describe('cópia local', () => {
  it('só guarda telas de dados que deram certo (FinBot fica de fora)', () => {
    expect(shouldPersistQuery(['month', '2026-12'], 'success')).toBe(true)
    expect(shouldPersistQuery(['transactions', { mes: '2026-12', page: 1 }], 'success')).toBe(true)
    expect(shouldPersistQuery(['month', '2026-12'], 'error')).toBe(false)
    expect(shouldPersistQuery(['ai-chat'], 'success')).toBe(false)
  })

  it('apaga tudo quando outra conta entra no aparelho', async () => {
    const qc = new QueryClient()
    expect(await ensureCacheOwner('ana', qc)).toBe(false)
    await enqueue('ana', input(100))
    await idb.set('query-cache', 'dados da ana')
    qc.setQueryData(['month', '2026-12'], { total: 1 })

    expect(await ensureCacheOwner('ana', qc)).toBe(false)
    expect(await idb.get('query-cache')).toBe('dados da ana')

    expect(await ensureCacheOwner('bia', qc)).toBe(true)
    expect(await idb.get('query-cache')).toBeUndefined()
    expect(await pendingItems()).toHaveLength(0)
    expect(qc.getQueryData(['month', '2026-12'])).toBeUndefined()
    expect(await idb.get('owner')).toBe('bia')
  })
})
