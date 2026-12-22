/**
 * Cofre no app Android/iOS: arquivo na pasta privada do app e segredos no
 * Keystore (Android) ou no Keychain (iOS). Importado só dentro do app.
 */
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { KeychainAccess, SecureStorage } from '@aparajita/capacitor-secure-storage'
import { fromBase64, randomBytes, toBase64, wipe, type Bytes } from './bytes'
import { VaultError } from './errors'
import type { GuardState } from './pin'
import { parseGuard, type DeviceStore, type GenerationStore } from './storage'

// Biblioteca SEM backup da nuvem no iOS; pasta de arquivos do app no Android.
const directory = Directory.LibraryNoCloud
const FOLDER = 'cofre'
const NAME_RE = /^geracao-(\d+)\.json$/
const path = (seq: number) => `${FOLDER}/geracao-${seq}.json`

export class FileGenerations implements GenerationStore {
  private async ensureFolder() {
    await Filesystem.mkdir({ path: FOLDER, directory, recursive: true }).catch(async () => {
      // "Já existe" também cai aqui: só é erro se a pasta não puder ser lida.
      await Filesystem.readdir({ path: FOLDER, directory })
    })
  }

  async list() {
    await this.ensureFolder()
    const { files } = await Filesystem.readdir({ path: FOLDER, directory })
    return files
      .map((f) => NAME_RE.exec(f.name)?.[1])
      .filter((n): n is string => n !== undefined)
      .map(Number)
      .sort((a, b) => b - a)
  }

  async read(seq: number) {
    try {
      const { data } = await Filesystem.readFile({ path: path(seq), directory, encoding: Encoding.UTF8 })
      return typeof data === 'string' ? data : null
    } catch {
      return null
    }
  }

  async commit(seq: number, text: string, expectedLatest: number | null) {
    const [latest = null] = await this.list()
    if (latest !== expectedLatest) throw new VaultError('conflict')
    // Grava com outro nome e só depois renomeia: um arquivo pela metade nunca vira a gravação mais nova.
    const draft = `${path(seq)}.parte`
    await Filesystem.writeFile({ path: draft, directory, data: text, encoding: Encoding.UTF8 })
    await Filesystem.rename({ from: draft, to: path(seq), directory, toDirectory: directory })
  }

  async remove(seqs: number[]) {
    for (const seq of seqs) await Filesystem.deleteFile({ path: path(seq), directory })
  }
}

const KEY = 'chave-do-aparelho'
const GUARD = 'tentativas'

// Só com o aparelho desbloqueado, só neste aparelho, nunca no iCloud.
const save = (key: string, value: string) =>
  SecureStorage.set(key, value, false, false, KeychainAccess.whenUnlockedThisDeviceOnly)

async function load(key: string): Promise<string | null> {
  const value = await SecureStorage.get(key, false, false)
  return typeof value === 'string' ? value : null
}

const importHmac = (raw: Bytes) =>
  crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])

export class NativeDevice implements DeviceStore {
  async getDeviceKey() {
    const stored = await load(KEY)
    if (!stored) return null
    const raw = fromBase64(stored)
    try {
      return raw.length === 32 ? await importHmac(raw) : null
    } finally {
      wipe(raw)
    }
  }

  async ensureDeviceKey() {
    const existing = await this.getDeviceKey()
    if (existing) return existing
    const raw = randomBytes(32)
    try {
      await save(KEY, toBase64(raw))
      return await importHmac(raw)
    } finally {
      wipe(raw)
    }
  }

  async removeDeviceKey() {
    await SecureStorage.remove(KEY, false)
  }

  async getGuard() {
    try {
      return parseGuard(JSON.parse((await load(GUARD)) ?? 'null'))
    } catch {
      return parseGuard(null)
    }
  }

  async updateGuard(change: (state: GuardState) => GuardState) {
    const next = change(await this.getGuard())
    await save(GUARD, JSON.stringify(next))
    return next
  }
}
