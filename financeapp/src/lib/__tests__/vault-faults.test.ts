/** O cofre quando algo dá errado no meio: falta de espaço, app fechado, arquivo estragado, duas janelas. */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { backupPasswordProblem, suggestBackupPassword } from '../vault/backup'
import type { BiometricProvider } from '../vault/biometric'
import { randomBytes } from '../vault/bytes'
import type { KdfParams } from '../vault/crypto'
import { isVaultError } from '../vault/errors'
import { closeDb, IndexedDbDevice, IndexedDbGenerations } from '../vault/storage'
import { Vault } from '../vault/vault'

interface Doc { notes: string[] }
const KDF: KdfParams = { alg: 'argon2id', m: 64, t: 1, p: 1 }
const PIN = '482915'
const OTHER = '730164'

/** Disco que falha quando o teste manda. */
class FaultyGenerations extends IndexedDbGenerations {
  failCommit: 'before' | 'after' | null = null
  async commit(seq: number, text: string, expected: number | null) {
    if (this.failCommit === 'before') throw new DOMException('sem espaço', 'QuotaExceededError')
    await super.commit(seq, text, expected)
    if (this.failCommit === 'after') throw new Error('a conexão caiu depois de gravar')
  }
}
class FaultyDevice extends IndexedDbDevice {
  full = false
  updateGuard(change: Parameters<IndexedDbDevice['updateGuard']>[0]) {
    return this.full ? Promise.reject(new DOMException('sem espaço', 'QuotaExceededError')) : super.updateGuard(change)
  }
}
class FakeBiometric implements BiometricProvider {
  secret = randomBytes(32)
  /** Janela do sistema que ninguém responde. */
  pending: Promise<never> | null = null
  label = async () => 'Digital'
  enroll = async () => this.pending ?? { secret: this.secret.slice(), meta: { kind: 'native' as const, id: 'x' } }
  release = async () => this.pending ?? this.secret.slice()
  forget = async () => {}
}

let disk = new FaultyGenerations()
let device = new FaultyDevice()
let biometric = new FakeBiometric()
let upgrade = (raw: unknown) => raw as Doc
const open = () => new Vault<Doc>({ generations: disk, device, biometric, upgrade: (raw) => upgrade(raw), kdf: KDF, now: () => 1_000_000 })
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (isVaultError(e) ? e.code : `outro: ${e}`))

async function rewrite(seq: number, change: (header: Record<string, never>) => void) {
  const file = JSON.parse((await disk.read(seq)) as string) as { header: string }
  const header = JSON.parse(file.header)
  change(header)
  file.header = JSON.stringify(header)
  await disk.remove([seq])
  await new IndexedDbGenerations().commit(seq, JSON.stringify(file), (await disk.list())[0] ?? null)
}
const other = (text: string) => (text[0] === 'A' ? 'B' : 'A') + text.slice(1)

async function withPin() {
  const vault = open()
  await vault.start()
  await vault.create({ notes: ['1'] })
  const recovery = await vault.setPin(PIN)
  return { vault, recovery }
}

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
  disk = new FaultyGenerations()
  device = new FaultyDevice()
  biometric = new FakeBiometric()
  upgrade = (raw) => raw as Doc
})

describe('gravação interrompida', () => {
  it('restaurar uma cópia sem espaço não estraga o cofre antigo: o PIN continua abrindo', async () => {
    await withPin()
    const vault = open()
    await vault.start()
    disk.failCommit = 'before'
    expect(await code(vault.replaceDamaged({ notes: ['da cópia'] }))).toBe('write_failed')
    disk.failCommit = null
    const again = open()
    await again.start()
    await again.unlockWithPin(PIN)
    expect(again.getState().data).toEqual({ notes: ['1'] })
  })

  it('erro que chega depois de gravar não duplica o lançamento', async () => {
    const vault = open()
    await vault.start()
    await vault.create({ notes: [] })
    disk.failCommit = 'after'
    expect(await code(vault.mutate((d) => { d.notes.push('mercado') }))).toBe('ok')
    disk.failCommit = null
    await vault.mutate((d) => { d.notes.push('padaria') })
    expect(vault.getState().data?.notes).toEqual(['mercado', 'padaria'])
  })

  it('falha em uma janela não apaga o que a outra gravou', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: [] })
    const b = open()
    await b.start()
    await a.mutate((d) => { d.notes.push('da A') })
    disk.failCommit = 'before'
    expect(await code(b.mutate((d) => { d.notes.push('da B') }))).toBe('write_failed')
    disk.failCommit = null
    const c = open()
    await c.start()
    expect(c.getState()).toMatchObject({ recovered: false, data: { notes: ['da A'] } })
  })

  it('duas janelas terminando o cadastro juntas: uma vence e o cofre abre', async () => {
    const [a, b] = [open(), open()]
    await Promise.all([a.start(), b.start()])
    const results = await Promise.all([code(a.create({ notes: ['A'] })), code(b.create({ notes: ['B'] }))])
    expect(results.sort()).toEqual(['conflict', 'ok'])
    expect(await open().start()).toBe('open')
  })

  it('recuperação que não grava volta a ficar trancada, e o código antigo ainda vale', async () => {
    const { vault, recovery } = await withPin()
    await vault.lock()
    disk.failCommit = 'before'
    expect(await code(vault.resetWithRecovery(recovery, OTHER))).toBe('write_failed')
    expect(vault.getState()).toMatchObject({ status: 'locked', data: null })
    disk.failCommit = null
    expect(await code(vault.resetWithRecovery(recovery, OTHER))).toBe('ok')
  })

  it('sem espaço para contar a tentativa, não testa o PIN e explica o motivo', async () => {
    const { vault } = await withPin()
    await vault.lock()
    device.full = true
    expect(await code(vault.unlockWithPin(PIN))).toBe('write_failed')
    device.full = false
    expect(await code(vault.unlockWithPin(PIN))).toBe('ok')
  })
})

describe('gravação mais nova estragada', () => {
  async function threeSaves(pin: boolean) {
    const vault = open()
    await vault.start()
    await vault.create({ notes: ['1'] })
    if (pin) await vault.setPin(PIN)
    await vault.mutate((d) => { d.notes.push('2') })
    await vault.mutate((d) => { d.notes.push('3') })
    return (await disk.list())[0]
  }
  type Broken = { epoch: number; slots: { pin: { ct: string }; device: { ct: string; salt: string } } }
  const cases: [string, boolean, (h: Broken) => void][] = [
    ['parte do PIN', true, (h) => { h.slots.pin.ct = other(h.slots.pin.ct) }],
    ['número das chaves', true, (h) => { h.epoch += 5 }],
    ['parte do aparelho', false, (h) => { h.slots.device.ct = other(h.slots.device.ct) }],
    ['texto inválido', false, (h) => { h.slots.device.salt = '%%%' }],
  ]
  it.each(cases)('%s: abre a gravação anterior e avisa', async (_name, pin, damage) => {
    const newest = await threeSaves(pin)
    await rewrite(newest, damage as never)
    const vault = open()
    await vault.start()
    if (pin) expect(await code(vault.unlockWithPin(PIN))).toBe('ok')
    expect(vault.getState()).toMatchObject({ status: 'open', recovered: true, data: { notes: ['1', '2'] } })
    // O aviso fica até a pessoa ver, mesmo que o app grave algo sozinho.
    await vault.mutate((d) => { d.notes.push('4') })
    expect(vault.getState().recovered).toBe(true)
    vault.dismissRecovered()
    expect(vault.getState().recovered).toBe(false)
    const again = open()
    await again.start()
    if (pin) await again.unlockWithPin(PIN)
    expect(again.getState()).toMatchObject({ recovered: false, data: { notes: ['1', '2', '4'] } })
  })

  it('PIN errado continua errado, sem gastar mais de uma tentativa', async () => {
    const newest = await threeSaves(true)
    await rewrite(newest, ((h: Broken) => { h.slots.pin.ct = other(h.slots.pin.ct) }) as never)
    const vault = open()
    await vault.start()
    expect(await code(vault.unlockWithPin(OTHER))).toBe('wrong_pin')
    expect((await device.getGuard()).fails).toBe(1)
  })
})

describe('versões do app', () => {
  it('dados inteiros que esta versão não entende não viram "danificado" nem voltam no tempo', async () => {
    const vault = open()
    await vault.start()
    await vault.create({ notes: ['1'] })
    await vault.mutate((d) => { d.notes.push('novo') })
    const before = await disk.list()
    upgrade = (raw) => {
      if ((raw as Doc).notes.includes('novo')) throw new Error('formato desconhecido')
      return raw as Doc
    }
    expect(await code(open().start())).toBe('unreadable')
    expect(await disk.list()).toEqual(before)
  })

  it('arquivo de uma versão mais nova pede atualização', async () => {
    const vault = open()
    await vault.start()
    await vault.create({ notes: ['1'] })
    await rewrite(1, ((h: { v: number }) => { h.v = 2 }) as never)
    expect(await code(open().start())).toBe('newer_version')
    expect(await code(open().replaceDamaged({ notes: [] }))).toBe('newer_version')
  })
})

describe('código de recuperação não guardado', () => {
  it('fica marcado até a pessoa confirmar, mesmo se o app fechar no meio', async () => {
    const { vault } = await withPin()
    expect(vault.getState().unsavedCode).toBe(true)
    const again = open()
    await again.start()
    await again.unlockWithPin(PIN)
    expect(again.getState().unsavedCode).toBe(true)
    await again.confirmRecoveryCode()
    expect(again.getState().unsavedCode).toBe(false)
    await again.enableBiometric(PIN)
    const third = open()
    await third.start()
    await third.unlockWithPin(PIN)
    expect(third.getState()).toMatchObject({ unsavedCode: false, hasBiometric: true })
    await third.setPin(OTHER, PIN)
    expect(third.getState().unsavedCode).toBe(true)
    await third.removePin(OTHER)
    expect(third.getState().unsavedCode).toBe(false)
  })
})

describe('tentativas e janelas', () => {
  it('chutes ao mesmo tempo em várias janelas contam um por um', async () => {
    await withPin()
    const windows = await Promise.all(Array.from({ length: 4 }, async () => {
      const w = open()
      await w.start()
      return w
    }))
    await Promise.all(windows.map((w) => code(w.unlockWithPin(OTHER))))
    expect((await device.getGuard()).fails).toBe(4)
  })

  it('trocar o PIN depois que outra janela gravou: falha uma vez e na seguinte dá certo', async () => {
    const { vault: a } = await withPin()
    const b = open()
    await b.start()
    await b.unlockWithPin(PIN)
    await a.mutate((d) => { d.notes.push('da A') })
    expect(await code(b.setPin(OTHER, PIN))).toBe('conflict')
    expect(await code(b.setPin(OTHER, PIN))).toBe('ok')
    expect(b.getState().data?.notes).toEqual(['1', 'da A'])
  })

  it('janela da biometria sem resposta não impede o bloqueio', async () => {
    const { vault } = await withPin()
    biometric.pending = new Promise<never>(() => {})
    void vault.enableBiometric(PIN).catch(() => {})
    await new Promise((resolve) => { setTimeout(resolve, 50) })
    await vault.lock()
    expect(vault.getState()).toMatchObject({ status: 'locked', data: null })
  })
})

describe('senha da cópia', () => {
  it('recusa senhas que alguém testaria primeiro e aceita uma frase', () => {
    for (const weak of ['password1234', 'senha1234567', 'maxfinance12', '123456789abc', '12345678901a', 'aaaaaaaabcd1', 'Flamengo2024', 'abcdefghijkl']) {
      expect(backupPasswordProblem(weak), weak).not.toBeNull()
    }
    for (const good of ['cavalo-azul-42-lua', 'meu gato come 7 pastéis', 'T9#kq2!vLm0x']) expect(backupPasswordProblem(good), good).toBeNull()
  })

  it('a senha sorteada sempre passa', () => {
    const made = Array.from({ length: 300 }, suggestBackupPassword)
    expect(new Set(made).size).toBe(300)
    for (const password of made) {
      expect(password).toMatch(/^([0-9a-z]{4}-){3}[0-9a-z]{4}$/)
      expect(backupPasswordProblem(password), password).toBeNull()
    }
  })
})
