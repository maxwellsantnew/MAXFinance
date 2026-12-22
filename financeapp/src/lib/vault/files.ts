/**
 * Escolher, ler e salvar arquivos pelo sistema do aparelho.
 *
 * Enquanto a janela do sistema está aberta, o app fica em segundo plano: o
 * bloqueio automático espera, mas só por um tempo limitado.
 */
import { isNativeApp, nativePlatform } from '../native'
import { isIosBrowser } from '../pwa'
import { BACKUP_EXTENSION } from './backup'
import { withoutAutoLock } from './client'
import { VaultError } from './errors'

const HOLD_LIMIT_MS = 5 * 60_000
const MAX_FILE_BYTES = 80 * 1024 * 1024

/** Segura o bloqueio até a janela do sistema fechar, no máximo por 5 minutos. */
async function whileSystemIsOpen<R>(work: Promise<R>): Promise<R> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<void>((resolve) => { timer = setTimeout(resolve, HOLD_LIMIT_MS) })
  void withoutAutoLock(() => Promise.race([work.then(() => {}, () => {}), limit])).finally(() => clearTimeout(timer))
  return work
}

/** Abre o seletor de arquivos. `null` se a pessoa desistir. */
export function pickFile(): Promise<File | null> {
  // Sem `accept`: o iPhone deixaria apagado um arquivo .maxbackup, que ele não conhece.
  const input = document.createElement('input')
  input.type = 'file'
  input.className = 'sr-only'
  input.tabIndex = -1
  input.setAttribute('aria-hidden', 'true')
  const picked = new Promise<File | null>((resolve) => {
    const finish = (file: File | null) => { input.remove(); resolve(file) }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => finish(null))
  })
  document.body.append(input)
  input.click()
  return whileSystemIsOpen(picked)
}

export async function readTextFile(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new VaultError('invalid_file', 'Este arquivo é grande demais para ser do MAXFinance.')
  try {
    return await file.text()
  } catch {
    throw new VaultError('invalid_file', 'Não foi possível ler o arquivo. Se ele está na nuvem, baixe para o aparelho e tente de novo.')
  }
}

export type SaveResult = 'shared' | 'downloaded' | 'cancelled'

const isCancel = (e: unknown) => {
  const { name, message } = (e ?? {}) as { name?: string; message?: string }
  return name === 'AbortError' || /cancel/i.test(message ?? '')
}

function download(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Celular tem a janela de compartilhar do sistema; no computador, baixar é mais claro. */
export const usesShareSheet = () => isNativeApp() || isIosBrowser() || /Android/.test(navigator.userAgent)

async function shareFromApp(name: string, text: string): Promise<SaveResult> {
  const [{ Directory, Encoding, Filesystem }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
  const directory = Directory.Cache
  // Sobras de uma vez em que o app fechou no meio.
  const { files } = await Filesystem.readdir({ path: '', directory }).catch(() => ({ files: [] }))
  for (const f of files) if (f.name.endsWith(`.${BACKUP_EXTENSION}`)) await Filesystem.deleteFile({ path: f.name, directory }).catch(() => {})
  const { uri } = await Filesystem.writeFile({ path: name, directory, data: text, encoding: Encoding.UTF8 }).catch(() => {
    throw new VaultError('write_failed')
  })
  try {
    await Share.share({ files: [uri], dialogTitle: 'Salvar cópia de segurança' })
    return 'shared'
  } catch (e) {
    if (isCancel(e)) return 'cancelled'
    throw new VaultError('write_failed', 'Não foi possível salvar o arquivo. Tente de novo.')
  } finally {
    // No Android, o app que recebeu ainda pode estar lendo o arquivo (que já é criptografado).
    const remove = () => Filesystem.deleteFile({ path: name, directory }).catch(() => {})
    if (nativePlatform() === 'android') setTimeout(remove, 60_000)
    else await remove()
  }
}

/** Entrega um arquivo para a pessoa guardar. Chame direto de um toque: o iPhone exige. */
export async function saveFile(name: string, text: string): Promise<SaveResult> {
  if (isNativeApp()) return whileSystemIsOpen(shareFromApp(name, text))
  const file = new File([text], name, { type: 'application/octet-stream' })
  if (usesShareSheet() && navigator.canShare?.({ files: [file] })) {
    try {
      await whileSystemIsOpen(navigator.share({ files: [file] }))
      return 'shared'
    } catch (e) {
      if (isCancel(e)) return 'cancelled'
      // O navegador recusou este tipo de arquivo: baixa.
    }
  }
  download(file)
  return 'downloaded'
}

/** Entrega um texto curto: janela de compartilhar no celular, arquivo .txt no computador. */
export async function saveText(name: string, text: string): Promise<SaveResult> {
  try {
    if (isNativeApp()) {
      const { Share } = await import('@capacitor/share')
      await whileSystemIsOpen(Share.share({ text }))
      return 'shared'
    }
    if (usesShareSheet() && navigator.share) {
      await whileSystemIsOpen(navigator.share({ text }))
      return 'shared'
    }
  } catch (e) {
    if (isCancel(e)) return 'cancelled'
    throw new VaultError('write_failed', 'Não foi possível compartilhar. Copie ou anote.')
  }
  download(new File([text], name, { type: 'text/plain' }))
  return 'downloaded'
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
