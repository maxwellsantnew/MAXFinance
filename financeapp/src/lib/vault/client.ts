/**
 * O cofre deste aparelho, pronto para a interface usar.
 *
 * Escolhe onde gravar (navegador ou app nativo), avisa as outras janelas quando
 * algo muda e bloqueia sozinho quando o app fica fora de uso.
 */
import { useSyncExternalStore } from 'react'
import { isNativeApp } from '../native'
import { upgradeData, type VaultData } from '../engine/schema'
import { PasskeyBiometric } from './biometric'
import { VaultError } from './errors'
import { IndexedDbDevice, IndexedDbGenerations } from './storage'
import { Vault, type VaultState, type VaultStatus } from './vault'

const INITIAL: VaultState<VaultData> = { status: 'unknown', data: null, hasPin: false, hasBiometric: false, recovered: false }

let vault: Vault<VaultData> | null = null
let booting: Promise<VaultStatus> | null = null
let channel: BroadcastChannel | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

async function build(): Promise<Vault<VaultData>> {
  if (!isNativeApp()) {
    return new Vault({
      generations: new IndexedDbGenerations(), device: new IndexedDbDevice(), biometric: new PasskeyBiometric(), upgrade: upgradeData,
    })
  }
  const [storage, biometric] = await Promise.all([import('./storage-native'), import('./biometric-native')])
  return new Vault({
    generations: new storage.FileGenerations(), device: new storage.NativeDevice(),
    biometric: new biometric.NativeBiometricProvider(), upgrade: upgradeData,
  })
}

/** Abre o cofre ao iniciar o app. Pode ser chamado de novo depois de um erro. */
export function bootVault(): Promise<VaultStatus> {
  booting ??= (async () => {
    vault ??= await build()
    vault.subscribe(emit)
    if (typeof BroadcastChannel !== 'undefined' && !channel) {
      channel = new BroadcastChannel('maxfinance-cofre')
      channel.onmessage = () => { vault?.refresh().catch(() => {}) }
    }
    return vault.start()
  })().catch((e) => {
    booting = null
    vault = null
    throw e
  })
  return booting
}

export function getVault(): Vault<VaultData> {
  if (!vault) throw new VaultError('locked')
  return vault
}

/** Avisa outras janelas abertas para relerem os dados. */
export const notifyOtherWindows = () => channel?.postMessage('mudou')

/** Muda os dados e grava. Só termina depois de salvo. */
export async function change<R>(mutation: (draft: VaultData) => R): Promise<R> {
  const result = await getVault().mutate(mutation)
  notifyOtherWindows()
  return result
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const snapshot = () => vault?.getState() ?? INITIAL

export const useVaultState = (): VaultState<VaultData> => useSyncExternalStore(subscribe, snapshot, () => INITIAL)

// Tela de entrada ----------------------------------------------------------------------
let heldGate: VaultStatus | null = null

/**
 * Mantém a tela de entrada atual mesmo depois que o cofre abrir por baixo dela.
 * Serve para a pessoa terminar o que começou (ex.: guardar o código de
 * recuperação). Devolve a função que libera a tela.
 */
export function holdGate(): () => void {
  heldGate = snapshot().status
  emit()
  return () => {
    heldGate = null
    emit()
  }
}

/** Estado que decide qual tela de entrada mostrar. */
export const useGateStatus = (): VaultStatus =>
  useSyncExternalStore(subscribe, () => heldGate ?? snapshot().status, () => INITIAL.status)

/** Pede ao navegador para não apagar os dados quando faltar espaço. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return isNativeApp() || (await navigator.storage?.persist?.()) === true
  } catch {
    return false
  }
}

// Bloqueio automático ------------------------------------------------------------------
/** Sem tocar na tela por tanto tempo, bloqueia mesmo com o app aberto. */
const IDLE_MS = 5 * 60_000
let holds = 0

/** Não bloqueia enquanto a pessoa escolhe ou compartilha um arquivo pelo sistema. */
export async function withoutAutoLock<R>(run: () => Promise<R>): Promise<R> {
  holds++
  try {
    return await run()
  } finally {
    holds--
  }
}

/** Liga o bloqueio automático e a cobertura da tela em segundo plano. */
export function startAutoLock(): () => void {
  let hiddenAt: number | null = null
  let lastTouch = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  const root = document.documentElement
  const armed = () => snapshot().status === 'open' && snapshot().hasPin && holds === 0
  const limit = () => (snapshot().data?.settings.autolock_seconds ?? 60) * 1000
  const lock = () => vault?.lock() ?? Promise.resolve()

  const onVisibility = () => {
    clearTimeout(timer)
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      // Cobre os valores: o sistema pode guardar uma foto desta tela.
      root.classList.add('coberto')
      if (armed()) timer = setTimeout(() => { if (armed()) void lock() }, limit())
      return
    }
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt
    hiddenAt = null
    lastTouch = Date.now()
    // Primeiro bloqueia, depois descobre: nada aparece no meio do caminho.
    const ready = armed() && away >= limit() ? lock() : Promise.resolve()
    void ready.finally(() => root.classList.remove('coberto'))
  }
  const onTouch = () => { lastTouch = Date.now() }
  const idle = setInterval(() => {
    if (armed() && document.visibilityState === 'visible' && Date.now() - lastTouch >= IDLE_MS) void lock()
  }, 15_000)

  document.addEventListener('visibilitychange', onVisibility)
  for (const name of ['pointerdown', 'keydown', 'scroll'] as const) document.addEventListener(name, onTouch, { passive: true, capture: true })
  return () => {
    clearTimeout(timer)
    clearInterval(idle)
    document.removeEventListener('visibilitychange', onVisibility)
    for (const name of ['pointerdown', 'keydown', 'scroll'] as const) document.removeEventListener(name, onTouch, { capture: true })
  }
}
