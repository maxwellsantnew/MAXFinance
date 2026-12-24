import { useCallback } from 'react'
import type { Settings } from '@/lib/engine/schema'
import { errorMessage } from '@/lib/errors'
import { useUpdateSettings } from '@/lib/queries'
import { useUI } from '@/lib/store'

/** Grava uma preferência na hora. Devolve `false` se não conseguiu (e avisa). */
export function useSaveSettings() {
  const { mutateAsync } = useUpdateSettings()
  const toast = useUI((s) => s.toast)
  return useCallback(async (patch: Partial<Settings>) => {
    try {
      await mutateAsync(patch)
      return true
    } catch (e) {
      toast(errorMessage(e), 'error')
      return false
    }
  }, [mutateAsync, toast])
}
