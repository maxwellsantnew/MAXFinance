import { useEffect, useState, type ReactNode } from 'react'
import { LogoMark } from '@/components/brand/Logo'
import { followAppearance } from '@/lib/appearance'
import { errorMessage } from '@/lib/errors'
import { isIosBrowser, isStandalone } from '@/lib/pwa'
import { bootVault, startAutoLock, useGateStatus, useVaultState } from '@/lib/vault/client'
import DamagedScreen from './DamagedScreen'
import InstallScreen from './InstallScreen'
import LockScreen from './LockScreen'
import Onboarding from './Onboarding'

/** Tela simples com a marca: aparece enquanto o cofre abre. */
function Opening({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return (
    <main className="gate" aria-busy={!error}>
      <LogoMark size={72} />
      {error && (
        <>
          <h1 className="text-lg font-bold">Não foi possível abrir</h1>
          <p role="alert" className="text-sm text-soft">{error}</p>
          <button type="button" className="btn-primary" onClick={onRetry}>Tentar de novo</button>
        </>
      )}
    </main>
  )
}

/**
 * Porta de entrada: nenhuma tela com dados é montada antes de o cofre abrir, e
 * todas são desmontadas quando ele bloqueia.
 */
export function Gate({ children }: { children: ReactNode }) {
  const { data } = useVaultState()
  const status = useGateStatus()
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [needsInstall, setNeedsInstall] = useState(false)

  useEffect(() => {
    setError(null)
    setNeedsInstall(isIosBrowser() && !isStandalone())
    bootVault().catch((e) => setError(errorMessage(e)))
  }, [attempt])

  useEffect(() => startAutoLock(), [])

  // Só em desenvolvimento: window.__demo() preenche o app com dados de exemplo.
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') void import('@/lib/demo').then((m) => m.exposeDemo())
  }, [])

  const theme = data?.settings.theme
  const palette = data?.settings.palette
  useEffect(() => (theme && palette ? followAppearance({ theme, palette }) : undefined), [theme, palette])

  if (status === 'open') return <>{children}</>
  if (status === 'locked') return <LockScreen />
  if (status === 'damaged') return <DamagedScreen />
  if (status === 'empty') {
    // No iPhone, o app instalado tem um cofre separado do Safari: instala antes de começar.
    if (needsInstall) return <InstallScreen onContinue={() => setNeedsInstall(false)} />
    return <Onboarding />
  }
  return <Opening error={error} onRetry={() => setAttempt((n) => n + 1)} />
}
