import { getVault } from '@/lib/vault/client'

let manual = false

/** Bloqueio pedido pela pessoa: a biometria não deve abrir tudo de novo logo em seguida. */
export function lockNow(): Promise<void> {
  manual = true
  return getVault().lock()
}

/** Lê e limpa o sinal de bloqueio manual. */
export function wasLockedByHand(): boolean {
  const value = manual
  manual = false
  return value
}
