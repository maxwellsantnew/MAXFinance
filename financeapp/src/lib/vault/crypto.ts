/**
 * Criptografia do cofre. Só primitivas conhecidas, sem nada inventado:
 *
 *  - AES-256-GCM (WebCrypto) para cifrar dados e chaves. O GCM também detecta
 *    qualquer alteração no arquivo.
 *  - Argon2id para transformar PIN e senha em chave, de propósito devagar e com
 *    bastante memória, para encarecer a tentativa e erro.
 *  - HKDF-SHA-256 para separar chaves de usos diferentes.
 *
 * Se o aparelho não tiver esses recursos, o app para com um aviso claro. Não
 * existe caminho alternativo "mais fraco".
 */
import { argon2id } from 'hash-wasm'
import { concat, fromBase64, randomBytes, toBase64, utf8, wipe, type Bytes } from './bytes'
import { VaultError } from './errors'

export interface KdfParams {
  alg: 'argon2id'
  /** Memória em KiB. */
  m: number
  /** Repetições. */
  t: number
  /** Paralelismo. */
  p: number
}

/** 64 MiB e 3 passagens: acima do mínimo da OWASP (19 MiB e 2 passagens). */
export const DEFAULT_KDF: KdfParams = { alg: 'argon2id', m: 64 * 1024, t: 3, p: 1 }

/** Texto cifrado: vetor inicial e conteúdo, em base64. */
export interface Sealed {
  iv: string
  ct: string
}

const KEY_BYTES = 32
const IV_BYTES = 12

export function assertCryptoAvailable() {
  if (typeof crypto === 'undefined' || !crypto.subtle || typeof crypto.getRandomValues !== 'function') {
    throw new VaultError('unsupported')
  }
}

export const newRawKey = (): Bytes => randomBytes(KEY_BYTES)

/** Importa uma chave AES que não pode mais ser lida de volta pelo JavaScript. */
export function importAesKey(raw: Bytes): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function seal(key: CryptoKey, plain: Bytes, aad: Bytes): Promise<Sealed> {
  const iv = randomBytes(IV_BYTES)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, plain)
  return { iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) }
}

/** Lança um erro se a chave estiver errada ou se qualquer byte tiver mudado. */
export async function unseal(key: CryptoKey, sealed: Sealed, aad: Bytes): Promise<Bytes> {
  const iv = fromBase64(sealed.iv)
  if (iv.length !== IV_BYTES) throw new VaultError('damaged')
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, fromBase64(sealed.ct))
  return new Uint8Array(plain)
}

/** Limites aceitos ao abrir um arquivo: evita travar o aparelho com parâmetros absurdos. */
export function assertKdfParams(p: unknown): asserts p is KdfParams {
  const v = p as Partial<KdfParams> | null
  const int = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max
  if (!v || v.alg !== 'argon2id' || !int(v.m, 8, 256 * 1024) || !int(v.t, 1, 10) || !int(v.p, 1, 4)) {
    throw new VaultError('invalid_file')
  }
}

export async function stretchSecret(secret: string, salt: Bytes, params: KdfParams): Promise<Bytes> {
  try {
    const out = await argon2id({
      password: utf8(secret.normalize('NFKC')),
      salt,
      memorySize: params.m,
      iterations: params.t,
      parallelism: params.p,
      hashLength: KEY_BYTES,
      outputType: 'binary',
    })
    return new Uint8Array(out)
  } catch {
    // Sem WebAssembly ou sem memória livre.
    throw new VaultError('unsupported', 'Não foi possível preparar a chave. Feche outros apps e tente de novo.')
  }
}

export async function hkdf(ikm: Bytes, salt: Bytes, info: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: utf8(info) }, base, 256))
  try {
    return await importAesKey(bits)
  } finally {
    wipe(bits)
  }
}

export async function hmac(key: CryptoKey, data: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data))
}

export async function kekFromPin(pin: string, salt: Bytes, params: KdfParams, deviceKey: CryptoKey): Promise<CryptoKey> {
  const stretched = await stretchSecret(pin, salt, params)
  // O PIN sozinho é curto. A chave do aparelho entra na conta para que uma cópia
  // do arquivo, levada para outro lugar, não possa ser testada PIN por PIN.
  const bound = await hmac(deviceKey, concat(utf8('maxfinance/pin/v1'), stretched))
  const ikm = concat(stretched, bound)
  try {
    return await hkdf(ikm, salt, 'maxfinance/pin-kek/v1')
  } finally {
    wipe(stretched, bound, ikm)
  }
}

export async function kekFromDevice(deviceKey: CryptoKey, salt: Bytes): Promise<CryptoKey> {
  const ikm = await hmac(deviceKey, concat(utf8('maxfinance/device/v1'), salt))
  try {
    return await hkdf(ikm, salt, 'maxfinance/device-kek/v1')
  } finally {
    wipe(ikm)
  }
}

// Código de recuperação --------------------------------------------------------------
/** Base32 de Crockford: sem I, L, O e U, que se confundem com 1, 0 e V. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const CODE_LENGTH = 24

/** 24 caracteres = 120 bits de sorteio: inviável de adivinhar. */
export function newRecoveryCode(): string {
  const chars = Array.from(randomBytes(CODE_LENGTH), (b) => ALPHABET[b & 31])
  return chars.join('').replace(/(.{4})(?=.)/g, '$1-')
}

export function normalizeRecoveryCode(input: string): string | null {
  const clean = input.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0')
  if (clean.length !== CODE_LENGTH || [...clean].some((c) => !ALPHABET.includes(c))) return null
  return clean
}

export function kekFromRecovery(normalizedCode: string, salt: Bytes): Promise<CryptoKey> {
  return hkdf(utf8(normalizedCode), salt, 'maxfinance/recovery-kek/v1')
}

export function kekFromBiometric(secret: Bytes, salt: Bytes): Promise<CryptoKey> {
  return hkdf(secret, salt, 'maxfinance/biometric-kek/v1')
}
