/**
 * Entrega um arquivo de texto para a pessoa guardar: no celular abre a folha de
 * compartilhar do sistema; no computador, baixa.
 */
import { isNativeApp, nativePlatform } from './native'
import { withoutAutoLock } from './vault/client'

export interface TextFile {
  name: string
  text: string
  type: string
}
export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled'

const FOLDER = 'para-compartilhar'
/** No Android o outro app ainda pode estar lendo o arquivo quando a folha fecha. */
const ANDROID_KEEP_MS = 60_000

const isCancel = (e: unknown) => e instanceof Error && (e.name === 'AbortError' || /cancel/i.test(e.message))

async function shareNative(file: TextFile): Promise<ShareOutcome> {
  const [{ Directory, Encoding, Filesystem }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
  const directory = Directory.Cache
  const clean = () => Filesystem.rmdir({ path: FOLDER, directory, recursive: true }).catch(() => {})
  // Também apaga o que tiver sobrado se o app foi fechado no meio da vez anterior.
  await clean()
  let shared = false
  try {
    const { uri } = await Filesystem.writeFile({ path: `${FOLDER}/${file.name}`, directory, data: file.text, encoding: Encoding.UTF8, recursive: true })
    await Share.share({ title: file.name, files: [uri], dialogTitle: 'Guardar ou enviar o arquivo' })
    shared = true
    return 'shared'
  } catch (e) {
    if (isCancel(e)) return 'cancelled'
    throw e
  } finally {
    if (shared && nativePlatform() === 'android') setTimeout(clean, ANDROID_KEEP_MS)
    else await clean()
  }
}

function download(file: File): ShareOutcome {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  // Alguns navegadores só começam a baixar depois do clique terminar.
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
  return 'downloaded'
}

async function shareWeb({ name, text, type }: TextFile): Promise<ShareOutcome> {
  const file = new File([text], name, { type })
  // No computador, baixar direto é mais simples do que a janela de compartilhar.
  const touch = window.matchMedia('(pointer: coarse)').matches
  if (!touch || !navigator.canShare?.({ files: [file] })) return download(file)
  try {
    await navigator.share({ files: [file] })
    return 'shared'
  } catch (e) {
    if (isCancel(e)) return 'cancelled'
    return download(file)
  }
}

/** Chame direto do toque no botão: o iPhone só abre a folha de compartilhar assim. */
export const shareTextFile = (file: TextFile): Promise<ShareOutcome> =>
  withoutAutoLock(() => (isNativeApp() ? shareNative(file) : shareWeb(file)))
