/** Regras do PIN e das tentativas erradas. */
import { VaultError } from './errors'

export const PIN_MIN = 6
export const PIN_MAX = 12

/** Recusa PINs que alguém testaria primeiro: repetidos, sequências e pares repetidos. */
export function isAcceptablePin(pin: string): boolean {
  if (!/^\d+$/.test(pin) || pin.length < PIN_MIN || pin.length > PIN_MAX) return false
  const digits = [...pin].map(Number)
  const steps = digits.slice(1).map((d, i) => (d - digits[i] + 10) % 10)
  if (steps.every((s) => s === steps[0]) && [0, 1, 9].includes(steps[0])) return false
  for (const size of [2, 3]) {
    if (pin.length % size === 0 && pin === pin.slice(0, size).repeat(pin.length / size)) return false
  }
  return true
}

export function assertAcceptablePin(pin: string) {
  if (!isAcceptablePin(pin)) throw new VaultError('invalid_pin')
}

export interface GuardState {
  fails: number
  /** Instante (ms) a partir do qual uma nova tentativa é aceita. */
  until: number
  /** Instante da última tentativa; detecta relógio atrasado de propósito. */
  last: number
}

export const EMPTY_GUARD: GuardState = { fails: 0, until: 0, last: 0 }

const SECOND = 1000
const DELAYS = [30 * SECOND, 60 * SECOND, 5 * 60 * SECOND, 15 * 60 * SECOND, 60 * 60 * SECOND]
const FREE_TRIES = 4

/** Espera depois de `fails` erros seguidos. Nunca apaga os dados. */
export function delayAfter(fails: number): number {
  if (fails <= FREE_TRIES) return 0
  return DELAYS[Math.min(fails - FREE_TRIES - 1, DELAYS.length - 1)]
}

/** Relógio voltou no tempo: recomeça a espera inteira a partir de agora. */
export function normalizeGuard(state: GuardState, now: number): GuardState {
  if (state.fails === 0 || now >= state.last) return state
  return { ...state, last: now, until: now + delayAfter(state.fails) }
}

export function remainingWait(state: GuardState, now: number): number {
  if (state.fails === 0) return 0
  return Math.min(Math.max(0, state.until - now), delayAfter(state.fails))
}

export function registerFailure(state: GuardState, now: number): GuardState {
  const fails = state.fails + 1
  return { fails, until: now + delayAfter(fails), last: now }
}
