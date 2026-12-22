import { PIN_MAX, PIN_MIN } from '@/lib/vault/pin'

/** Diz por que um PIN foi recusado. Segue as mesmas regras de `isAcceptablePin`. */
export function pinProblem(pin: string): string | null {
  if (!/^\d+$/.test(pin) || pin.length < PIN_MIN || pin.length > PIN_MAX) return `Use de ${PIN_MIN} a ${PIN_MAX} números.`
  const digits = [...pin].map(Number)
  const steps = digits.slice(1).map((d, i) => (d - digits[i] + 10) % 10)
  if (steps.every((s) => s === 0)) return 'Este PIN repete um só número, fácil de adivinhar. Escolha outro.'
  if (steps.every((s) => s === 1) || steps.every((s) => s === 9)) return 'Este PIN é uma sequência, fácil de adivinhar. Escolha outro.'
  for (const size of [2, 3]) {
    if (pin.length % size === 0 && pin === pin.slice(0, size).repeat(pin.length / size)) {
      return `Este PIN só repete "${pin.slice(0, size)}", fácil de adivinhar. Escolha outro.`
    }
  }
  return null
}

/** 28000 -> "0:28". */
export function formatWait(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** 300000 -> "5 minutos", para leitores de tela. */
export function spokenWait(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  if (seconds < 60) return seconds === 1 ? '1 segundo' : `${seconds} segundos`
  const minutes = Math.ceil(seconds / 60)
  return minutes === 1 ? '1 minuto' : `${minutes} minutos`
}
