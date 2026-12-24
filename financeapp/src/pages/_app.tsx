import type { AppProps } from 'next/app'
import Head from 'next/head'
import { useEffect } from 'react'
import { Gate } from '@/components/gate/Gate'
import Toaster from '@/components/ui/Toaster'
import { body, display } from '@/lib/fonts'
import { setupNativeApp } from '@/lib/native'
import { registerPwa } from '@/lib/pwa'
import { startAutoLock } from '@/lib/vault/client'
import '../styles/globals.css'

/** Páginas que não mostram dados da pessoa: abrem sem passar pelo cofre. */
const PUBLIC_PAGES = new Set(['/termos', '/privacidade', '/privacidade-app', '/404'])

export default function App({ Component, pageProps, router }: AppProps) {
  useEffect(() => {
    registerPwa()
    let cleanup = () => {}
    let cancelled = false
    setupNativeApp().then((fn) => {
      if (cancelled) fn()
      else cleanup = fn
    })
    return () => {
      cancelled = true
      cleanup()
    }
  }, [])

  // Aqui, e não na porta de entrada: vale também nas páginas de texto, com o cofre aberto por trás.
  useEffect(() => startAutoLock(), [])

  const page = <Component {...pageProps} />
  return (
    <>
      <style jsx global>{`
        :root {
          --font-display: ${display.style.fontFamily};
          --font-body: ${body.style.fontFamily};
        }
      `}</style>
      <Head>
        <title>MAXFinance</title>
        <meta name="description" content="Suas finanças guardadas só com você: sem login, sem internet e criptografadas no aparelho." />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>
      {PUBLIC_PAGES.has(router.pathname) ? page : <Gate>{page}</Gate>}
      <Toaster />
      {/* Cobre os valores quando o app vai para segundo plano. */}
      <div className="privacy-cover" aria-hidden />
    </>
  )
}
