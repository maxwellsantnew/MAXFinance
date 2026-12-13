import { CloudOff, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { isNativeApp } from '@/lib/native'
import { useOutboxCount } from '@/lib/offline/outbox'

/** Aviso do modo offline (só no app de celular). */
export default function OfflineBanner() {
  const [native, setNative] = useState(false)
  const [online, setOnline] = useState(true)
  const pending = useOutboxCount((s) => s.count)

  useEffect(() => {
    setNative(isNativeApp())
    setOnline(navigator.onLine)
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  if (!native || (online && pending === 0)) return null
  return (
    <div className="offline-banner" role="status">
      {online ? <RefreshCw size={14} aria-hidden /> : <CloudOff size={14} aria-hidden />}
      <span>
        {online
          ? `Enviando ${pending} lançamento(s) feito(s) sem internet…`
          : `Sem internet: mostrando os dados salvos no aparelho${pending ? ` · ${pending} lançamento(s) aguardando envio` : ''}.`}
      </span>
    </div>
  )
}
