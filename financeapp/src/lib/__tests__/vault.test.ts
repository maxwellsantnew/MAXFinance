import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it } from 'vitest'
import { createBackup, openBackup } from '../vault/backup'
import type { BiometricProvider } from '../vault/biometric'
import { randomBytes } from '../vault/bytes'
import { normalizeRecoveryCode, type KdfParams } from '../vault/crypto'
import { isVaultError } from '../vault/errors'
import { delayAfter, isAcceptablePin } from '../vault/pin'
import { closeDb, IndexedDbDevice, IndexedDbGenerations } from '../vault/storage'
import { Vault } from '../vault/vault'

interface Doc { notes: string[] }
const KDF: KdfParams = { alg: 'argon2id', m: 64, t: 1, p: 1 }
const PIN = '482915'
const OTHER = '730164'

class FakeBiometric implements BiometricProvider {
  secret: Uint8Array<ArrayBuffer> | null = null
  label = async () => 'Digital'
  enroll = async () => {
    this.secret = randomBytes(32)
    return { secret: this.secret.slice(), meta: { kind: 'native' as const, id: 'x' } }
  }
  release = async () => (this.secret ?? randomBytes(32)).slice()
  forget = async () => { this.secret = null }
}

let clock = 1_000_000
const generations = new IndexedDbGenerations()
const biometric = new FakeBiometric()
const open = () =>
  new Vault<Doc>({ generations, device: new IndexedDbDevice(), biometric, upgrade: (raw) => raw as Doc, kdf: KDF, now: () => clock })

const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (isVaultError(e) ? e.code : `outro: ${e}`))

/** Troca um pedaço do arquivo gravado, como faria um defeito no disco. */
async function tamper(seq: number, change: (text: string) => string) {
  const text = (await generations.read(seq)) as string
  await generations.remove([seq])
  const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('maxfinance-cofre'); r.onsuccess = () => ok(r.result) })
  await new Promise<void>((ok) => {
    const tx = db.transaction('generations', 'readwrite')
    tx.objectStore('generations').put(change(text), seq)
    tx.oncomplete = () => ok()
  })
  db.close()
}

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
  biometric.secret = null
  clock = 1_000_000
})

describe('cofre sem PIN', () => {
  it('começa vazio, guarda e reabre sozinho', async () => {
    const a = open()
    expect(await a.start()).toBe('empty')
    await a.create({ notes: [] })
    await a.mutate((d) => { d.notes.push('segredo-visivel') })
    const b = open()
    expect(await b.start()).toBe('open')
    expect(b.getState().data).toEqual({ notes: ['segredo-visivel'] })
  })

  it('não grava nada legível no disco', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: ['segredo-visivel'] })
    for (const seq of await generations.list()) {
      const text = (await generations.read(seq)) as string
      expect(text).not.toContain('segredo')
      expect(text).not.toContain('notes')
    }
  })

  it('não cria por cima de um cofre que já existe', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: ['original'] })
    expect(await code(open().create({ notes: [] }))).toBe('conflict')
  })

  it('um erro no meio da mudança não altera nada', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: ['1'] })
    await expect(a.mutate((d) => { d.notes.push('2'); throw new Error('falhou') })).rejects.toThrow('falhou')
    expect(a.getState().data).toEqual({ notes: ['1'] })
    await a.mutate((d) => { d.notes.push('3') })
    expect(a.getState().data).toEqual({ notes: ['1', '3'] })
  })

  it('mantém só as últimas gerações', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: [] })
    for (let i = 0; i < 6; i++) await a.mutate((d) => { d.notes.push(String(i)) })
    expect(await generations.list()).toEqual([7, 6, 5])
  })

  it('gravações simultâneas entram em fila e nenhuma se perde', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: [] })
    await Promise.all(Array.from({ length: 20 }, (_, i) => a.mutate((d) => { d.notes.push(String(i)) })))
    const b = open()
    await b.start()
    expect(b.getState().data?.notes).toHaveLength(20)
  })

  it('duas janelas abertas não sobrescrevem uma à outra', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: [] })
    const b = open()
    await b.start()
    await a.mutate((d) => { d.notes.push('da A') })
    await a.mutate((d) => { d.notes.push('da A de novo') })
    await b.mutate((d) => { d.notes.push('da B') })
    expect(b.getState().data?.notes).toEqual(['da A', 'da A de novo', 'da B'])
  })
})

describe('arquivo danificado', () => {
  it('usa a gravação anterior e avisa', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: ['1'] })
    await a.mutate((d) => { d.notes.push('2') })
    await tamper(2, (t) => t.slice(0, -10) + 'AAAA' + t.slice(-6))
    const b = open()
    expect(await b.start()).toBe('open')
    expect(b.getState()).toMatchObject({ recovered: true, data: { notes: ['1'] } })
    await b.mutate((d) => { d.notes.push('3') })
    const c = open()
    await c.start()
    expect(c.getState().data).toEqual({ notes: ['1', '3'] })
  })

  it('mudar o cabeçalho também é detectado', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: ['1'] })
    await tamper(1, (t) => t.replace('\\"epoch\\":1', '\\"epoch\\":2'))
    expect(await open().start()).toBe('damaged')
  })

  it('nunca trata um cofre ilegível como app novo', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: ['1'] })
    await tamper(1, () => 'lixo')
    const b = open()
    expect(await b.start()).toBe('damaged')
    expect(await code(b.create({ notes: [] }))).toBe('conflict')
    await b.replaceDamaged({ notes: ['da cópia'] })
    const c = open()
    expect(await c.start()).toBe('open')
    expect(c.getState().data).toEqual({ notes: ['da cópia'] })
  })
})

describe('PIN', () => {
  async function withPin() {
    const a = open()
    await a.start()
    await a.create({ notes: ['1'] })
    const recovery = await a.setPin(PIN)
    return { a, recovery }
  }

  it('recusa PIN óbvio', () => {
    for (const pin of ['000000', '123456', '654321', '121212', '123123', '890123', '12345', 'abcdef', '1234567890123']) {
      expect(isAcceptablePin(pin), pin).toBe(false)
    }
    expect(isAcceptablePin(PIN)).toBe(true)
  })

  it('com PIN, os dados só abrem com ele', async () => {
    await withPin()
    const b = open()
    expect(await b.start()).toBe('locked')
    expect(b.getState().data).toBeNull()
    expect(await code(b.mutate(() => 0))).toBe('locked')
    expect(await code(b.unlockWithPin(OTHER))).toBe('wrong_pin')
    await b.unlockWithPin(PIN)
    expect(b.getState()).toMatchObject({ status: 'open', data: { notes: ['1'] } })
  })

  it('bloquear tira os dados da memória', async () => {
    const { a } = await withPin()
    await a.lock()
    expect(a.getState()).toMatchObject({ status: 'locked', data: null })
  })

  it('definir o PIN apaga as gravações que abriam sem ele', async () => {
    await withPin()
    const seqs = await generations.list()
    expect(seqs).toHaveLength(1)
    expect(await generations.read(seqs[0])).not.toContain('\\"device\\"')
  })

  it('trocar o PIN invalida o PIN e o código antigos', async () => {
    const { a, recovery } = await withPin()
    expect(await code(a.setPin(OTHER, '999111'))).toBe('wrong_pin')
    const next = await a.setPin(OTHER, PIN)
    expect(next).not.toBe(recovery)
    await a.lock()
    expect(await code(a.unlockWithPin(PIN))).toBe('wrong_pin')
    expect(await code(a.resetWithRecovery(recovery, PIN))).toBe('wrong_code')
    await a.unlockWithPin(OTHER)
    expect(a.getState().status).toBe('open')
  })

  it('PIN antigo não abre uma gravação antiga que sobrou', async () => {
    const { a } = await withPin()
    const [oldSeq] = await generations.list()
    const oldText = (await generations.read(oldSeq)) as string
    await a.setPin(OTHER, PIN)
    // Simula queda de energia antes de apagar a gravação antiga.
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('maxfinance-cofre'); r.onsuccess = () => ok(r.result) })
    await new Promise<void>((ok) => { const tx = db.transaction('generations', 'readwrite'); tx.objectStore('generations').put(oldText, oldSeq); tx.oncomplete = () => ok() })
    db.close()
    const b = open()
    await b.start()
    expect(await code(b.unlockWithPin(PIN))).toBe('wrong_pin')
    await b.unlockWithPin(OTHER)
    expect(await generations.list()).not.toContain(oldSeq)
  })

  it('tirar o PIN volta a abrir sozinho', async () => {
    const { a } = await withPin()
    await a.removePin(PIN)
    expect(await open().start()).toBe('open')
  })

  it('o código de recuperação define um PIN novo', async () => {
    const { a, recovery } = await withPin()
    await a.lock()
    const messy = ` ${recovery.toLowerCase().replace(/-/g, ' ')} `
    await a.resetWithRecovery(messy, OTHER)
    await a.lock()
    await a.unlockWithPin(OTHER)
    expect(a.getState().data).toEqual({ notes: ['1'] })
  })

  it('o código de recuperação funciona mesmo sem a chave do aparelho', async () => {
    const { recovery } = await withPin()
    await new IndexedDbDevice().removeDeviceKey()
    const b = open()
    await b.start()
    expect(await code(b.unlockWithPin(PIN))).toBe('device_key_missing')
    await b.resetWithRecovery(recovery, OTHER)
    expect(b.getState().status).toBe('open')
  })

  it('uma cópia do arquivo não abre em outro aparelho, mesmo com o PIN certo', async () => {
    await withPin()
    await new IndexedDbDevice().removeDeviceKey()
    await new IndexedDbDevice().ensureDeviceKey()
    const b = open()
    await b.start()
    expect(await code(b.unlockWithPin(PIN))).toBe('wrong_pin')
  })

  it('espera cada vez mais depois de errar', async () => {
    const { a } = await withPin()
    await a.lock()
    for (let i = 0; i < 4; i++) expect(await code(a.unlockWithPin(OTHER))).toBe('wrong_pin')
    expect(await a.waitTime()).toBe(0)
    expect(await code(a.unlockWithPin(OTHER))).toBe('wrong_pin')
    expect(await a.waitTime()).toBe(30_000)
    // Nem o PIN certo passa durante a espera, nem depois de reabrir o app.
    expect(await code(a.unlockWithPin(PIN))).toBe('locked_out')
    const b = open()
    await b.start()
    expect(await code(b.unlockWithPin(PIN))).toBe('locked_out')
    // Atrasar o relógio não ajuda.
    clock -= 500_000
    expect(await b.waitTime()).toBe(30_000)
    expect(await code(b.unlockWithPin(PIN))).toBe('locked_out')
    clock += 30_001
    await b.unlockWithPin(PIN)
    expect(b.getState().status).toBe('open')
    expect(delayAfter(50)).toBe(3_600_000)
  })

  it('apagar tudo remove dados e chaves', async () => {
    const { a } = await withPin()
    await a.destroy()
    expect(await generations.list()).toEqual([])
    expect(await new IndexedDbDevice().getDeviceKey()).toBeNull()
    expect(await open().start()).toBe('empty')
  })
})

describe('biometria', () => {
  it('abre com a biometria, exige o PIN para ativar e cai ao trocar o PIN', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: ['1'] })
    await a.setPin(PIN)
    expect(await code(a.enableBiometric(OTHER))).toBe('wrong_pin')
    await a.enableBiometric(PIN)
    await a.lock()
    await a.unlockWithBiometric()
    expect(a.getState()).toMatchObject({ status: 'open', hasBiometric: true })
    await a.setPin(OTHER, PIN)
    expect(a.getState().hasBiometric).toBe(false)
    expect(biometric.secret).toBeNull()
  })

  it('um segredo diferente (outra digital cadastrada) não abre', async () => {
    const a = open()
    await a.start()
    await a.create({ notes: [] })
    await a.setPin(PIN)
    await a.enableBiometric(PIN)
    await a.lock()
    biometric.secret = randomBytes(32)
    expect(await code(a.unlockWithBiometric())).toBe('biometric_failed')
  })
})

describe('cópia de segurança', () => {
  const password = 'cavalo-azul-42-lua'
  it('abre de volta com o mesmo conteúdo e recusa senha errada ou arquivo alterado', async () => {
    const data = { notes: ['salário', 'mercado'] }
    const { text, digest } = await createBackup(data, password, { kdf: KDF })
    expect(text).not.toContain('mercado')
    expect(await openBackup(text, password)).toMatchObject({ data, digest })
    expect(await code(openBackup(text, 'outra-senha-qualquer'))).toBe('wrong_password')
    const at = text.length - 40
    const flipped = text.slice(0, at) + (text[at] === 'A' ? 'B' : 'A') + text.slice(at + 1)
    expect(await code(openBackup(flipped, password))).toBe('wrong_password')
    expect(await code(openBackup('{"oi":1}', password))).toBe('invalid_file')
    expect(await code(openBackup(text.replace('\\"m\\":64', '\\"m\\":99999999'), password))).toBe('invalid_file')
  })
  it('exige senha forte', async () => {
    for (const weak of ['curta', '123456789012', 'aaaaaaaaaaaaaaaa']) {
      expect(await code(createBackup({}, weak, { kdf: KDF }))).toBe('wrong_password')
    }
  })
})

describe('código de recuperação', () => {
  it('aceita letras parecidas e recusa tamanho errado', () => {
    expect(normalizeRecoveryCode('oil1-0000-0000-0000-0000-0000')).toBe('011100000000000000000000')
    expect(normalizeRecoveryCode('ABCD')).toBeNull()
  })
})
