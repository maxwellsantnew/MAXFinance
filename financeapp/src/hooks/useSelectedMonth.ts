import { useRouter } from 'next/router'
import { useCallback, useMemo } from 'react'
import { currentMonthKey, isValidMonthKey, type MonthKey } from '@/lib/dates'

/** Mês selecionado, guardado na URL (?mes=2026-11). Sem parâmetro = mês atual. */
export function useSelectedMonth(): [MonthKey, (m: MonthKey) => void] {
  const router = useRouter()
  const raw = router.query.mes
  const month = useMemo(() => {
    const value = Array.isArray(raw) ? raw[0] : raw
    return isValidMonthKey(value) ? value : currentMonthKey()
  }, [raw])

  const setMonth = useCallback(
    (m: MonthKey) => {
      const query = { ...router.query, mes: m }
      if (m === currentMonthKey()) delete (query as Record<string, unknown>).mes
      router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false })
    },
    [router],
  )
  return [month, setMonth]
}

/** Link interno que mantém o mês selecionado. */
export function useMonthHref() {
  const router = useRouter()
  const raw = router.query.mes
  const mes = Array.isArray(raw) ? raw[0] : raw
  return (path: string) => (isValidMonthKey(mes) ? `${path}?mes=${mes}` : path)
}
