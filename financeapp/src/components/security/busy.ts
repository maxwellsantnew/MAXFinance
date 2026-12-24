import { useCallback, useEffect, useRef, useState } from 'react'

/** Espera a tela desenhar "Abrindo…" antes de uma conta pesada, que trava a tela por um instante. */
export function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 120)
    requestAnimationFrame(() => setTimeout(() => { clearTimeout(timer); resolve() }, 0))
  })
}

/** Roda uma ação por vez: toques repetidos enquanto ela não termina são ignorados. */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const run = useCallback(async (work: () => Promise<void>) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    try {
      await nextPaint()
      await work()
    } finally {
      running.current = false
      if (mounted.current) setBusy(false)
    }
  }, [])
  return { busy, run }
}
