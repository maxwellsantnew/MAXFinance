/**
 * O cofre: guarda TODOS os dados do app em um único documento criptografado.
 *
 *   dados ──AES-256-GCM──> arquivo          (chave de dados, sorteada)
 *   chave de dados ──embrulhada por──> chave do aparelho      (sem PIN)
 *                                   └> PIN + chave do aparelho (com PIN)
 *                                   └> código de recuperação   (com PIN)
 *                                   └> biometria               (opcional)
 *
 * O PIN não é uma "tela na frente dos dados": sem ele a chave não existe.
 * Com o app bloqueado, a chave e os dados saem da memória do app.
 */
import { fromBase64, fromUtf8, randomBytes, toBase64, utf8, wipe, type Bytes } from './bytes'
import type { BiometricMeta, BiometricProvider } from './biometric'
import {
  assertCryptoAvailable, assertKdfParams, DEFAULT_KDF, importAesKey, kekFromBiometric, kekFromDevice, kekFromPin,
  kekFromRecovery, newRawKey, newRecoveryCode, normalizeRecoveryCode, seal, unseal, type KdfParams, type Sealed,
} from './crypto'
import { isVaultError, VaultError } from './errors'
import { assertAcceptablePin, EMPTY_GUARD, normalizeGuard, registerFailure, remainingWait } from './pin'
import type { DeviceStore, GenerationStore } from './storage'

const MAGIC = 'MAXFINANCE-COFRE'
const VERSION = 1
/** Quantas gravações anteriores ficam guardadas como rede de segurança. */
const KEEP_GENERATIONS = 3

interface Slot extends Sealed { salt: string }
interface Slots {
  device?: Slot
  pin?: Slot & { kdf: KdfParams }
  recovery?: Slot
  biometric?: Slot & { meta: BiometricMeta }
}

interface Header {
  magic: typeof MAGIC
  v: number
  vaultId: string
  /** Muda quando as chaves são trocadas. Gerações de chaves antigas são apagadas. */
  epoch: number
  seq: number
  slots: Slots
  /** Existe um código de recuperação que a pessoa ainda não confirmou ter guardado. */
  unsavedCode?: true
}

/** O cabeçalho é gravado como texto para ser autenticado exatamente como está. */
interface FileFormat { header: string; body: Sealed }

export type VaultStatus = 'unknown' | 'empty' | 'locked' | 'open' | 'damaged'

export interface VaultState<T> {
  status: VaultStatus
  data: T | null
  hasPin: boolean
  hasBiometric: boolean
  /** Verdadeiro quando a gravação mais nova estava danificada e abrimos a anterior. */
  recovered: boolean
  /** O código de recuperação atual foi criado, mas ninguém confirmou que o guardou. */
  unsavedCode: boolean
}

export interface VaultDeps<T> {
  generations: GenerationStore
  device: DeviceStore
  biometric: BiometricProvider
  /** Ajusta dados gravados por versões anteriores do app. */
  upgrade: (raw: unknown) => T
  kdf?: KdfParams
  now?: () => number
}

type SlotName = keyof Slots
interface Generation { seq: number; header: Header; file: FileFormat }

export class Vault<T extends object> {
  private header: Header | null = null
  private key: CryptoKey | null = null
  private latest: number | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private readonly listeners = new Set<() => void>()
  private readonly kdf: KdfParams
  private readonly now: () => number
  private state: VaultState<T> = { status: 'unknown', data: null, hasPin: false, hasBiometric: false, recovered: false, unsavedCode: false }

  constructor(private readonly deps: VaultDeps<T>) {
    this.kdf = deps.kdf ?? DEFAULT_KDF
    this.now = deps.now ?? Date.now
  }

  getState = (): VaultState<T> => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private set(patch: Partial<VaultState<T>>) {
    this.state = {
      ...this.state,
      hasPin: !!this.header?.slots.pin,
      hasBiometric: !!this.header?.slots.biometric,
      unsavedCode: !!this.header?.unsavedCode,
      ...patch,
    }
    this.listeners.forEach((l) => l())
  }

  /** Uma operação por vez: gravação, troca de PIN e bloqueio nunca se misturam. */
  private exclusive<R>(run: () => Promise<R>): Promise<R> {
    const result = this.queue.then(run)
    this.queue = result.catch(() => {})
    return result
  }

  private requireOpen(): { header: Header; key: CryptoKey; data: T } {
    if (this.state.status !== 'open' || !this.header || !this.key || !this.state.data) throw new VaultError('locked')
    return { header: this.header, key: this.key, data: this.state.data }
  }

  // Ler do disco -----------------------------------------------------------------------
  /** Gerações legíveis, da mais nova para a mais antiga. Atualiza `latest`. */
  private async readAll(): Promise<Generation[]> {
    const seqs = await this.deps.generations.list()
    this.latest = seqs[0] ?? null
    const out: Generation[] = []
    for (const seq of seqs) {
      const text = await this.deps.generations.read(seq)
      const parsed = text === null ? null : parseFile(text)
      if (parsed && parsed.header.seq === seq) out.push({ seq, ...parsed })
    }
    return out
  }

  /** Decifra a gravação mais nova que esta chave abre; se ela estiver danificada, usa a anterior. */
  private async load(key: CryptoKey, generations: Generation[]) {
    for (const { seq, header, file } of generations) {
      let plain: Bytes
      try {
        plain = await unseal(key, file.body, utf8(file.header))
      } catch {
        continue
      }
      let data: T
      try {
        data = this.deps.upgrade(JSON.parse(fromUtf8(plain)))
      } catch (e) {
        // O arquivo está inteiro, quem não entendeu foi o app: avisar, nunca voltar no tempo.
        throw isVaultError(e) ? e : new VaultError('unreadable')
      } finally {
        wipe(plain)
      }
      this.key = key
      this.header = header
      // Gravações feitas antes da última troca de chaves não valem mais.
      const stale = generations.filter((g) => g.header.epoch < header.epoch).map((g) => g.seq)
      if (stale.length > 0) await this.deps.generations.remove(stale).catch(() => {})
      this.set({ status: 'open', data, recovered: this.state.recovered || seq !== this.latest })
      return
    }
    throw new VaultError('damaged')
  }

  /**
   * Tenta abrir com o cabeçalho mais novo. Se a parte `slot` dele estiver
   * danificada, a mesma parte costuma estar inteira nas gravações anteriores.
   * Só vale para gravações com as MESMAS chaves: um PIN antigo nunca volta a abrir.
   */
  private async openWith(generations: Generation[], slot: SlotName, rawFor: (header: Header) => Promise<Bytes>) {
    const newest = generations[0]
    if (!newest) throw new VaultError('damaged')
    const tried = new Set<string>()
    let failure: unknown
    for (const { header } of generations) {
      const id = JSON.stringify(header.slots[slot] ?? null)
      if (tried.has(id) || header.vaultId !== newest.header.vaultId || header.epoch !== newest.header.epoch) continue
      tried.add(id)
      try {
        const raw = await rawFor(header)
        const key = await importAesKey(raw)
        wipe(raw)
        return await this.load(key, generations)
      } catch (e) {
        if (!isVaultError(e) || !['damaged', 'wrong_pin', 'wrong_code'].includes(e.code)) throw e
        // O primeiro erro é o que explica melhor o problema.
        failure ??= e
      }
    }
    throw failure
  }

  private async requireDeviceKey(): Promise<CryptoKey> {
    const key = await this.deps.device.getDeviceKey()
    if (!key) throw new VaultError('device_key_missing')
    return key
  }

  /** Descobre se há cofre neste aparelho; sem PIN, já abre. */
  start(): Promise<VaultStatus> {
    return this.exclusive(async () => {
      assertCryptoAvailable()
      const generations = await this.readAll()
      const newest = generations[0]
      if (!newest) {
        // Há arquivos, mas nenhum legível: nunca fingir que é um app novo.
        this.set({ status: this.latest === null ? 'empty' : 'damaged', data: null })
        return this.state.status
      }
      this.header = newest.header
      if (newest.header.slots.pin) {
        this.set({ status: 'locked', data: null })
        return 'locked'
      }
      try {
        const deviceKey = await this.requireDeviceKey()
        await this.openWith(generations, 'device', async (header) => {
          const slot = header.slots.device
          if (!slot) throw new VaultError('damaged')
          return unwrap(header, 'device', await kekFromDevice(deviceKey, fromBase64(slot.salt)), 'damaged')
        })
      } catch (e) {
        if (!isVaultError(e, 'damaged') && !isVaultError(e, 'device_key_missing')) throw e
        this.set({ status: 'damaged', data: null })
      }
      return this.state.status
    })
  }

  /** Outra janela gravou: relê do disco. Se as chaves mudaram, bloqueia. */
  refresh(): Promise<void> {
    return this.exclusive(async () => {
      if (this.state.status !== 'open' || !this.key || !this.header) return
      await this.reload(this.key, this.header)
    })
  }

  private async reload(key: CryptoKey, header: Header) {
    const generations = await this.readAll()
    const newest = generations[0]
    if (!newest || newest.header.vaultId !== header.vaultId || newest.header.epoch !== header.epoch) {
      this.key = null
      this.header = newest?.header ?? null
      this.set({ status: newest ? 'locked' : 'empty', data: null })
      throw new VaultError('locked')
    }
    await this.load(key, generations)
  }

  /** O disco tem exatamente este texto? Insiste um pouco: no iPhone a conexão pode cair e voltar. */
  private async isStored(seq: number, text: string): Promise<boolean> {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await new Promise((resolve) => { setTimeout(resolve, 50 * attempt) })
      const stored = await this.deps.generations.read(seq).catch(() => null)
      if (stored !== null) return stored === text
    }
    return false
  }

  // Gravar -----------------------------------------------------------------------------
  private async write(data: T, base: Header, key: CryptoKey, options: { dropOthers?: boolean } = {}) {
    const expected = this.latest
    const seq = (expected ?? 0) + 1
    const headerText = JSON.stringify({ ...base, seq } satisfies Header)
    const plain = utf8(JSON.stringify(data))
    const body = await seal(key, plain, utf8(headerText))
    wipe(plain)
    const text = JSON.stringify({ header: headerText, body } satisfies FileFormat)
    try {
      await this.deps.generations.commit(seq, text, expected)
    } catch (e) {
      if (isVaultError(e, 'conflict')) throw e
      // Um erro aqui pode chegar depois de os dados já estarem no disco: quem decide é a conferência abaixo.
    }
    // Relê o que foi gravado: só confia depois de conferir. Não apaga o que achar de
    // diferente, porque pode ser a gravação de outra janela.
    if (!(await this.isStored(seq, text))) throw new VaultError('write_failed')
    this.latest = seq
    this.header = JSON.parse(headerText) as Header
    this.key = key
    const all = await this.deps.generations.list().catch(() => [] as number[])
    const old = all.filter((s) => s < seq).slice(options.dropOthers ? 0 : KEEP_GENERATIONS - 1)
    await this.deps.generations.remove(old).catch(() => {})
    this.set({ status: 'open', data })
  }

  /**
   * Muda os dados. `change` recebe uma cópia; se algo falhar (inclusive a
   * gravação), os dados continuam como estavam. Só termina depois de gravar.
   */
  mutate<R>(change: (draft: T) => R): Promise<R> {
    return this.exclusive(async () => {
      for (let attempt = 0; ; attempt++) {
        const { header, key, data } = this.requireOpen()
        const draft = structuredClone(data)
        const result = change(draft)
        // Mesma conferência da leitura: o app nunca grava algo que ele não consiga abrir depois.
        const next = this.deps.upgrade(draft)
        try {
          await this.write(next, header, key)
          return result
        } catch (e) {
          if (!isVaultError(e, 'conflict') || attempt >= 3) throw e
          await this.reload(key, header)
        }
      }
    })
  }

  // Criar, substituir e apagar -----------------------------------------------------------
  /** Cria um cofre novo, sem PIN. Não funciona se já existir um cofre. */
  create(initial: T): Promise<void> {
    return this.exclusive(async () => {
      assertCryptoAvailable()
      await this.readAll()
      if (this.latest !== null) throw new VaultError('conflict')
      await this.initialize(initial)
    })
  }

  /** Só para cofre que não abre: troca tudo por dados vindos de uma cópia de segurança. */
  replaceDamaged(data: T): Promise<void> {
    return this.exclusive(async () => {
      if (this.state.status === 'open') throw new VaultError('conflict')
      await this.readAll()
      await this.initialize(data)
    })
  }

  /** A pessoa viu o aviso de que abrimos a gravação anterior. */
  dismissRecovered = () => this.set({ recovered: false })

  private async initialize(data: T) {
    const vaultId = toBase64(randomBytes(16))
    // A mesma chave de antes, se houver: se a gravação falhar no meio, o cofre antigo continua abrindo.
    const deviceKey = await this.deps.device.ensureDeviceKey()
    const raw = newRawKey()
    try {
      const header: Header = {
        magic: MAGIC, v: VERSION, vaultId, epoch: 1, seq: 0,
        slots: { device: await deviceSlot(raw, vaultId, deviceKey) },
      }
      await this.write(data, header, await importAesKey(raw), { dropOthers: true })
      this.set({ recovered: false })
      await this.clearGuard()
    } finally {
      wipe(raw)
    }
  }

  /** Apaga tudo deste aparelho. Não dá para desfazer. */
  destroy(): Promise<void> {
    return this.exclusive(async () => {
      const meta = this.header?.slots.biometric?.meta
      // A chave primeiro: sem ela, o que sobrar no disco já não abre.
      await this.deps.device.removeDeviceKey()
      await this.deps.generations.remove(await this.deps.generations.list())
      if (meta) await this.deps.biometric.forget(meta).catch(() => {})
      await this.clearGuard()
      this.key = null
      this.header = null
      this.latest = null
      this.set({ status: 'empty', data: null, recovered: false })
    })
  }

  // Bloquear e desbloquear ---------------------------------------------------------------
  lock(): Promise<void> {
    return this.exclusive(async () => {
      if (this.state.status !== 'open' || !this.header?.slots.pin) return
      this.key = null
      this.set({ status: 'locked', data: null, recovered: false })
    })
  }

  /** Quanto falta para poder tentar o PIN de novo, em ms. */
  async waitTime(): Promise<number> {
    const now = this.now()
    return remainingWait(normalizeGuard(await this.deps.device.getGuard(), now), now)
  }

  private clearGuard = () => this.deps.device.updateGuard(() => EMPTY_GUARD).catch(() => {})

  /** Conta a tentativa ANTES de testar o PIN: fechar o app no meio não zera nada. */
  private async guarded<R>(attempt: () => Promise<R>): Promise<R> {
    const now = this.now()
    let before = EMPTY_GUARD
    let wait = 0
    const counted = await this.deps.device.updateGuard((stored) => {
      before = normalizeGuard(stored, now)
      wait = remainingWait(before, now)
      return wait > 0 ? before : registerFailure(before, now)
    }).catch(() => {
      // Sem conseguir contar, não testa o PIN: seria um jeito de tentar sem limite.
      throw new VaultError('write_failed', 'O aparelho está sem espaço livre. Libere um pouco e tente de novo. Seus dados continuam guardados.')
    })
    if (wait > 0) throw new VaultError('locked_out', undefined, wait)
    try {
      const result = await attempt()
      await this.clearGuard()
      return result
    } catch (e) {
      if (isVaultError(e, 'wrong_pin')) e.retryAfterMs = remainingWait(counted, this.now())
      // Erro que não é do PIN (sem memória, arquivo danificado) não conta como tentativa.
      else await this.deps.device.updateGuard((stored) => (stored.fails === counted.fails ? before : stored)).catch(() => {})
      throw e
    }
  }

  private async rawFromPin(header: Header, pin: string): Promise<Bytes> {
    const slot = header.slots.pin
    if (!slot) throw new VaultError('damaged')
    const kek = await kekFromPin(pin, fromBase64(slot.salt), slot.kdf, await this.requireDeviceKey())
    return unwrap(header, 'pin', kek, 'wrong_pin')
  }

  unlockWithPin(pin: string): Promise<void> {
    return this.exclusive(async () => {
      const generations = await this.readAll()
      await this.guarded(() => this.openWith(generations, 'pin', (header) => this.rawFromPin(header, pin)))
    })
  }

  async unlockWithBiometric(): Promise<void> {
    const newest = await this.exclusive(async () => (await this.readAll())[0])
    const slot = newest?.header.slots.biometric
    if (!slot) throw new VaultError('biometric_failed')
    // Fora da fila: a janela do sistema pode demorar, e nada deve esperar por ela.
    const secret = await this.deps.biometric.release(slot.meta)
    try {
      await this.exclusive(async () => {
        const generations = await this.readAll()
        if (generations[0]?.header.slots.biometric?.ct !== slot.ct) throw new VaultError('biometric_failed')
        const kek = await kekFromBiometric(secret, fromBase64(slot.salt))
        await this.openWith(generations, 'biometric', (header) => unwrap(header, 'biometric', kek, 'biometric_failed'))
      })
    } finally {
      wipe(secret)
    }
  }

  private async checkPin(pin: string): Promise<Bytes> {
    const { header } = this.requireOpen()
    return this.guarded(() => this.rawFromPin(header, pin))
  }

  /** Confere o PIN antes de uma ação delicada. Conta nas mesmas tentativas. */
  confirmPin(pin: string): Promise<void> {
    return this.exclusive(async () => {
      wipe(await this.checkPin(pin))
    })
  }

  /** Esqueceu o PIN: abre com o código e já define um PIN novo. Devolve o código novo. */
  resetWithRecovery(code: string, newPin: string): Promise<string> {
    return this.exclusive(async () => {
      assertAcceptablePin(newPin)
      const normalized = normalizeRecoveryCode(code)
      if (!normalized) throw new VaultError('wrong_code')
      await this.openWith(await this.readAll(), 'recovery', async (header) => {
        const slot = header.slots.recovery
        if (!slot) throw new VaultError('wrong_code')
        return unwrap(header, 'recovery', await kekFromRecovery(normalized, fromBase64(slot.salt)), 'wrong_code')
      })
      try {
        const recovery = await this.rotateWithPin(newPin)
        await this.clearGuard()
        return recovery
      } catch (e) {
        // O PIN novo não foi gravado: não deixar aberto com o PIN que a pessoa esqueceu.
        this.key = null
        this.set({ status: 'locked', data: null })
        throw e
      }
    })
  }

  // PIN e biometria ------------------------------------------------------------------------
  /**
   * Define ou troca o PIN e devolve um código de recuperação NOVO (o antigo deixa
   * de valer). Os dados são cifrados de novo com outra chave, e as gravações
   * antigas são apagadas. A biometria precisa ser ativada outra vez.
   */
  setPin(newPin: string, currentPin?: string): Promise<string> {
    return this.changeKeys(async () => {
      assertAcceptablePin(newPin)
      const { header } = this.requireOpen()
      if (header.slots.pin) wipe(await this.checkPin(currentPin ?? ''))
      return this.rotateWithPin(newPin)
    })
  }

  /** A pessoa confirmou que guardou o código de recuperação que está valendo. */
  confirmRecoveryCode(): Promise<void> {
    return this.changeKeys(async () => {
      const { header, key, data } = this.requireOpen()
      if (!header.unsavedCode) return
      const { unsavedCode: _done, ...rest } = header
      await this.write(data, rest, key)
    })
  }

  /** Operação nas chaves. Se outra janela gravou antes, relê: a próxima tentativa já dá certo. */
  private changeKeys<R>(run: () => Promise<R>): Promise<R> {
    return this.exclusive(async () => {
      try {
        return await run()
      } catch (e) {
        if (isVaultError(e, 'conflict') && this.key && this.header) await this.reload(this.key, this.header).catch(() => {})
        throw e
      }
    })
  }

  private async rotateWithPin(pin: string): Promise<string> {
    const code = newRecoveryCode()
    await this.rotate({ unsavedCode: true }, async (raw, vaultId) => {
      const deviceKey = await this.deps.device.ensureDeviceKey()
      const pinSalt = randomBytes(16)
      const recoverySalt = randomBytes(16)
      const recoveryKek = await kekFromRecovery(normalizeRecoveryCode(code) as string, recoverySalt)
      return {
        pin: {
          ...(await wrap(raw, vaultId, 'pin', await kekFromPin(pin, pinSalt, this.kdf, deviceKey), pinSalt)),
          kdf: this.kdf,
        },
        recovery: await wrap(raw, vaultId, 'recovery', recoveryKek, recoverySalt),
      }
    })
    return code
  }

  /** Tira o PIN. Os dados continuam cifrados com a chave do aparelho. */
  removePin(currentPin: string): Promise<void> {
    return this.changeKeys(async () => {
      wipe(await this.checkPin(currentPin))
      await this.rotate({}, async (raw, vaultId) => ({ device: await deviceSlot(raw, vaultId, await this.requireDeviceKey()) }))
    })
  }

  private async rotate(flags: Pick<Header, 'unsavedCode'>, slotsFor: (raw: Bytes, vaultId: string) => Promise<Slots>) {
    const { header, data } = this.requireOpen()
    const { unsavedCode: _old, ...base } = header
    const oldMeta = header.slots.biometric?.meta
    const raw = newRawKey()
    try {
      const slots = await slotsFor(raw, header.vaultId)
      await this.write(data, { ...base, ...flags, epoch: header.epoch + 1, slots }, await importAesKey(raw), { dropOthers: true })
    } finally {
      wipe(raw)
    }
    if (oldMeta) await this.deps.biometric.forget(oldMeta).catch(() => {})
  }

  biometricLabel = () => this.deps.biometric.label()

  async enableBiometric(currentPin: string): Promise<void> {
    const { raw, vaultId, epoch } = await this.exclusive(async () => {
      const { header } = this.requireOpen()
      return { raw: await this.checkPin(currentPin), vaultId: header.vaultId, epoch: header.epoch }
    })
    try {
      // Fora da fila: a janela do sistema pode demorar, e o bloqueio não pode esperar por ela.
      const { secret, meta } = await this.deps.biometric.enroll()
      const salt = randomBytes(16)
      const kek = await kekFromBiometric(secret, salt)
      wipe(secret)
      const biometric = { ...(await wrap(raw, vaultId, 'biometric', kek, salt)), meta }
      await this.changeKeys(async () => {
        const { header, key, data } = this.requireOpen()
        if (header.epoch !== epoch) throw new VaultError('conflict')
        await this.write(data, { ...header, slots: { ...header.slots, biometric } }, key)
      }).catch(async (e) => {
        await this.deps.biometric.forget(meta).catch(() => {})
        throw e
      })
    } finally {
      wipe(raw)
    }
  }

  disableBiometric(): Promise<void> {
    return this.changeKeys(async () => {
      const { header, key, data } = this.requireOpen()
      const { biometric, ...slots } = header.slots
      if (!biometric) return
      await this.write(data, { ...header, slots }, key, { dropOthers: true })
      await this.deps.biometric.forget(biometric.meta).catch(() => {})
    })
  }
}

// Formato do arquivo -----------------------------------------------------------------------
const slotAad = (vaultId: string, slot: SlotName) => utf8(`maxfinance/slot/v1/${vaultId}/${slot}`)

async function wrap(raw: Bytes, vaultId: string, slot: SlotName, kek: CryptoKey, salt: Bytes): Promise<Slot> {
  return { salt: toBase64(salt), ...(await seal(kek, raw, slotAad(vaultId, slot))) }
}

async function unwrap(header: Header, slot: SlotName, kek: CryptoKey, onError: 'damaged' | 'wrong_pin' | 'wrong_code' | 'biometric_failed') {
  const sealed = header.slots[slot]
  if (!sealed) throw new VaultError('damaged')
  try {
    return await unseal(kek, sealed, slotAad(header.vaultId, slot))
  } catch {
    throw new VaultError(onError)
  }
}

async function deviceSlot(raw: Bytes, vaultId: string, deviceKey: CryptoKey): Promise<Slot> {
  const salt = randomBytes(16)
  return wrap(raw, vaultId, 'device', await kekFromDevice(deviceKey, salt), salt)
}

const isSealed = (v: unknown): boolean =>
  !!v && typeof (v as Sealed).iv === 'string' && typeof (v as Sealed).ct === 'string'

const isBase64 = (v: unknown): boolean => typeof v === 'string' && v.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(v)
const isSlot = (v: Slot | null): boolean => !!v && [v.iv, v.ct, v.salt].every(isBase64)

/** `null` se o arquivo estiver danificado. Arquivo de uma versão mais nova do app é outra coisa: avisa. */
function parseFile(text: string): { header: Header; file: FileFormat } | null {
  try {
    const file = JSON.parse(text) as FileFormat
    if (typeof file.header !== 'string' || !isSealed(file.body)) return null
    const header = JSON.parse(file.header) as Header
    if (header.magic !== MAGIC) return null
    if (Number.isInteger(header.v) && header.v > VERSION) throw new VaultError('newer_version')
    if (header.v !== VERSION || typeof header.vaultId !== 'string') return null
    if (!Number.isInteger(header.epoch) || !Number.isInteger(header.seq) || !header.slots) return null
    if (!(Object.values(header.slots) as Slot[]).every(isSlot)) return null
    if (header.slots.pin) assertKdfParams(header.slots.pin.kdf)
    return { header, file }
  } catch (e) {
    if (isVaultError(e, 'newer_version')) throw e
    return null
  }
}
