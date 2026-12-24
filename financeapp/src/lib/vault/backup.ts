/**
 * Cópia de segurança (arquivo .maxbackup).
 *
 * Sai do app sempre criptografada, com uma senha própria, que não é o PIN. O
 * app também sabe ABRIR o arquivo de volta e comparar com o que foi salvo: é o
 * "Cofre conferido".
 */
import { fromBase64, fromUtf8, randomBytes, sha256Hex, toBase64, utf8, wipe, type Bytes } from './bytes'
import { assertKdfParams, DEFAULT_KDF, hkdf, newRecoveryCode, seal, stretchSecret, unseal, type KdfParams, type Sealed } from './crypto'
import { isVaultError, VaultError } from './errors'

const MAGIC = 'MAXFINANCE-BACKUP'
const VERSION = 1
export const BACKUP_EXTENSION = 'maxbackup'
export const MIN_BACKUP_PASSWORD = 12
const MAX_BYTES = 80 * 1024 * 1024

interface BackupHeader { magic: typeof MAGIC; v: number; created_at: string; kdf: KdfParams; salt: string }
interface BackupFile { header: string; body: Sealed }

export interface BackupContent {
  created_at: string
  /** Impressão digital do conteúdo; igual = mesmos dados. */
  digest: string
  data: unknown
}

/** O que quem tenta adivinhar testa primeiro. Conta como se não estivesse na senha. */
const COMMON = [
  'maxfinance', 'financas', 'dinheiro', 'password', 'mudar123', 'qwerty', 'asdfgh', 'zxcvbn', 'iloveyou', 'teamo', 'brasil',
  'flamengo', 'corinthians', 'palmeiras', 'santos', 'senha', 'admin', 'backup', 'copia', 'iphone', 'jesus', 'deus', 'amor',
]

/** Tira palavras comuns, repetições (aaaa) e sequências (1234, dcba): sobra o que é difícil de adivinhar. */
function unpredictable(password: string): string {
  let rest = password.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  for (const word of COMMON) rest = rest.split(word).join('')
  const codes = [...rest].map((c) => c.charCodeAt(0))
  return [...rest].filter((_, i) => {
    const step = codes[i] - codes[i - 1]
    return !(i >= 2 && Math.abs(step) <= 1 && codes[i - 1] - codes[i - 2] === step)
  }).join('')
}

export function backupPasswordProblem(password: string): string | null {
  if (password.length < MIN_BACKUP_PASSWORD) return `Use pelo menos ${MIN_BACKUP_PASSWORD} caracteres.`
  if (/^\d+$/.test(password)) return 'Misture letras e números.'
  const rest = unpredictable(password)
  if (rest.length < 9 || new Set(rest).size < 6) return 'Fácil de adivinhar. Evite sequências, repetições e palavras muito comuns.'
  return null
}

/** Senha sorteada, com 80 bits: impossível de adivinhar e sem letras que se confundem. */
export const suggestBackupPassword = (): string => newRecoveryCode().slice(0, 19).toLowerCase()

async function keyFor(password: string, salt: Bytes, kdf: KdfParams) {
  const stretched = await stretchSecret(password, salt, kdf)
  try {
    return await hkdf(stretched, salt, 'maxfinance/backup/v1')
  } finally {
    wipe(stretched)
  }
}

export async function createBackup(data: object, password: string, options: { now?: Date; kdf?: KdfParams } = {}) {
  const problem = backupPasswordProblem(password)
  if (problem) throw new VaultError('wrong_password', problem)
  const kdf = options.kdf ?? DEFAULT_KDF
  const salt = randomBytes(16)
  const created_at = (options.now ?? new Date()).toISOString()
  const header = JSON.stringify({ magic: MAGIC, v: VERSION, created_at, kdf, salt: toBase64(salt) } satisfies BackupHeader)
  const plain = utf8(JSON.stringify(data))
  const digest = await sha256Hex(plain)
  const body = await seal(await keyFor(password, salt, kdf), plain, utf8(header))
  wipe(plain)
  return { text: JSON.stringify({ header, body } satisfies BackupFile), created_at, digest }
}

export function looksLikeBackup(text: string): boolean {
  return text.slice(0, 200).includes(MAGIC)
}

/** Abre a cópia. O conteúdo ainda precisa passar pela validação dos dados. */
export async function openBackup(text: string, password: string): Promise<BackupContent> {
  if (text.length > MAX_BYTES) throw new VaultError('invalid_file')
  let file: BackupFile
  let header: BackupHeader
  try {
    file = JSON.parse(text) as BackupFile
    header = JSON.parse(file.header) as BackupHeader
    if (header.magic !== MAGIC || typeof header.salt !== 'string' || typeof header.created_at !== 'string') throw new Error()
    if (typeof file.body?.iv !== 'string' || typeof file.body?.ct !== 'string') throw new Error()
    assertKdfParams(header.kdf)
  } catch {
    throw new VaultError('invalid_file')
  }
  if (header.v !== VERSION) {
    throw new VaultError('invalid_file', 'Esta cópia foi feita por uma versão mais nova do app. Atualize o MAXFinance e tente de novo.')
  }
  try {
    const key = await keyFor(password, fromBase64(header.salt), header.kdf)
    const plain = await unseal(key, file.body, utf8(file.header))
    const digest = await sha256Hex(plain)
    const data: unknown = JSON.parse(fromUtf8(plain))
    wipe(plain)
    return { created_at: header.created_at, digest, data }
  } catch (e) {
    if (isVaultError(e, 'unsupported')) throw e
    throw new VaultError('wrong_password')
  }
}

export const backupFileName = (day: string) => `maxfinance-copia-${day}.${BACKUP_EXTENSION}`
