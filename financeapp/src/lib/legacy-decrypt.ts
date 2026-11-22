/**
 * Leitura dos dados da versão antiga do app (guardados no localStorage).
 *
 * A versão antiga "cifrava" os dados com uma chave fixa no código (formato
 * OpenSSL/CryptoJS: "Salted__" + sal + AES-256-CBC, chave derivada com MD5).
 * Isso nunca protegeu nada, porque a chave ia junto no site. A chave fica aqui
 * APENAS para ler esse formato uma última vez e migrar os dados para o servidor;
 * nada novo é cifrado com ela.
 */
import { md5 } from '@noble/hashes/legacy.js'

export const LEGACY_STORAGE_KEY = 'finance-store'
const LEGACY_PASSPHRASE = 'finance-ai-secure-key-2024'

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64.trim())
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** EVP_BytesToKey (MD5, 1 iteração), como o OpenSSL/CryptoJS. */
function evpBytesToKey(pass: Uint8Array, salt: Uint8Array, keyLen: number, ivLen: number) {
  const total = keyLen + ivLen
  const out = new Uint8Array(total)
  let prev = new Uint8Array(0)
  let offset = 0
  while (offset < total) {
    const input = new Uint8Array(prev.length + pass.length + salt.length)
    input.set(prev, 0)
    input.set(pass, prev.length)
    input.set(salt, prev.length + pass.length)
    prev = md5(input)
    out.set(prev.subarray(0, Math.min(prev.length, total - offset)), offset)
    offset += prev.length
  }
  return { key: out.slice(0, keyLen), iv: out.slice(keyLen, total) }
}

/** Decifra o texto salvo pela versão antiga e devolve o JSON (ou null). */
export async function decryptLegacyPayload(cipherText: string): Promise<unknown | null> {
  try {
    const raw = base64ToBytes(cipherText)
    const header = new TextDecoder().decode(raw.subarray(0, 8))
    if (header !== 'Salted__' || raw.length < 32) return null
    const salt = raw.subarray(8, 16)
    const data = raw.slice(16)
    const { key, iv } = evpBytesToKey(new TextEncoder().encode(LEGACY_PASSPHRASE), salt, 32, 16)
    const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'AES-CBC' }, false, ['decrypt'])
    const plain = await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, cryptoKey, data)
    let parsed: unknown = JSON.parse(new TextDecoder().decode(plain))
    // O store antigo serializava duas vezes (persist + encryptedStorage).
    if (typeof parsed === 'string') parsed = JSON.parse(parsed)
    if (parsed && typeof parsed === 'object' && 'state' in parsed) {
      return (parsed as { state: unknown }).state
    }
    return parsed
  } catch {
    return null
  }
}

/** Lê e decifra os dados antigos do localStorage deste aparelho, se existirem. */
export async function readLegacyData(): Promise<unknown | null> {
  if (typeof window === 'undefined') return null
  let stored: string | null = null
  try {
    stored = window.localStorage.getItem(LEGACY_STORAGE_KEY)
  } catch {
    return null
  }
  if (!stored) return null
  return decryptLegacyPayload(stored)
}

export function hasLegacyData(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage.getItem(LEGACY_STORAGE_KEY)
  } catch {
    return false
  }
}

export function clearLegacyData() {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY)
  } catch {
    // armazenamento indisponível: nada a apagar
  }
}
