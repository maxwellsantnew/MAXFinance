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

const INITIAL: VaultState<VaultData> = { status: 'unknown', data: null, hasPin: false, hasBiometric: false, recovered: false, unsavedCode: false }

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
    const status = await vault.start()
    // A cada abertura: o navegador pode ter recusado antes e aceitar depois que o app foi instalado.
    if (status !== 'empty') void requestPersistence()
    return status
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

/** Pede ao navegador para não apagar os dados quando faltar espaço. Devolve se ele aceitou. */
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
/** Espera máxima por uma janela do sistema (escolher arquivo, compartilhar, Face ID). */
const HOLD_MS = 5 * 60_000

/**
 * Tempo desde `start`. Usa o relógio, e não um timer, porque o iPhone congela os
 * timers do app em segundo plano. Relógio atrasado conta como tempo demais:
 * mudar a data do aparelho não pode manter o cofre aberto.
 */
function since(start: number): number {
  const elapsed = Date.now() - start
  return elapsed < -5_000 ? Infinity : Math.max(0, elapsed)
}

const holds = new Set<{ start: number; max: number }>()
const held = () => [...holds].some((h) => since(h.start) < h.max)

/** Não bloqueia enquanto `run` acontece, mas só até `max`. Se ele nunca terminar, o bloqueio volta. */
export async function withoutAutoLock<R>(run: () => Promise<R>, max = HOLD_MS): Promise<R> {
  const hold = { start: Date.now(), max }
  holds.add(hold)
  try {
    return await run()
  } finally {
    holds.delete(hold)
  }
}

/** Liga o bloqueio automático e a cobertura da tela em segundo plano. */
export function startAutoLock(): () => void {
  let hiddenAt: number | null = null
  let lastTouch = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  const root = document.documentElement

  /** Bloqueia se já passou da hora, com o app fora da tela ou parado. */
  const check = async () => {
    const { status, hasPin, data } = snapshot()
    if (status !== 'open' || !hasPin || held()) return
    const expired = hiddenAt === null
      ? since(lastTouch) >= IDLE_MS
      : since(hiddenAt) >= (data?.settings.autolock_seconds ?? 60) * 1000
    if (!expired) return
    // Quem estava com o código de recuperação na tela também sai dela.
    heldGate = null
    await vault?.lock()
  }

  const onVisibility = () => {
    clearTimeout(timer)
    if (document.visibilityState === 'hidden') {
      hiddenAt ??= Date.now()
      // Cobre os valores: o sistema pode guardar uma foto desta tela.
      root.classList.add('coberto')
      timer = setTimeout(() => void check(), (snapshot().data?.settings.autolock_seconds ?? 60) * 1000)
      return
    }
    // Primeiro bloqueia, depois descobre: nada aparece no meio do caminho.
    void check().catch(() => {}).finally(() => {
      hiddenAt = null
      lastTouch = Date.now()
      root.classList.remove('coberto')
    })
  }
  const onTouch = () => { lastTouch = Date.now() }
  const interval = setInterval(() => void check(), 15_000)

  document.addEventListener('visibilitychange', onVisibility)
  for (const name of ['pointerdown', 'keydown', 'scroll'] as const) document.addEventListener(name, onTouch, { passive: true, capture: true })
  return () => {
    clearTimeout(timer)
    clearInterval(interval)
    document.removeEventListener('visibilitychange', onVisibility)
    for (const name of ['pointerdown', 'keydown', 'scroll'] as const) document.removeEventListener(name, onTouch, { capture: true })
  }
}
