import { useCallback, useEffect, useRef } from 'react'
import { holdGate } from '@/lib/vault/client'

/** Segura a tela de entrada enquanto a pessoa termina, e sempre solta se a tela sair. */
export function useGateHold() {
  const held = useRef<(() => void) | null>(null)
  const release = useCallback(() => {
    held.current?.()
    held.current = null
  }, [])
  const hold = useCallback(() => { held.current ??= holdGate() }, [])
  useEffect(() => release, [release])
  return { hold, release }
}
