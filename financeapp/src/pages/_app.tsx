import type { AppProps } from 'next/app'
import Head from 'next/head'
import { useEffect, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '@/lib/api/client'
import { dmSans, syne } from '@/lib/fonts'
import { setupNativeApp } from '@/lib/native'
import Toaster from '@/components/ui/Toaster'
import '../styles/globals.css'

export default function App({ Component, pageProps }: AppProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
          },
        },
      }),
  )

  // App de celular (Capacitor): botão voltar, tela de abertura e dados atualizados ao reabrir.
  useEffect(() => {
    let cleanup = () => {}
    let cancelled = false
    setupNativeApp({ onResume: () => queryClient.invalidateQueries() }).then((fn) => {
      if (cancelled) fn()
      else cleanup = fn
    })
    return () => {
      cancelled = true
      cleanup()
    }
  }, [queryClient])

  return (
    <QueryClientProvider client={queryClient}>
      <style jsx global>{`
        :root {
          --font-display: ${syne.style.fontFamily};
          --font-body: ${dmSans.style.fontFamily};
        }
      `}</style>
      <Head>
        <title>FinanceAI – Controle Financeiro Inteligente</title>
        <meta name="description" content="Controle suas finanças com inteligência artificial." />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>
      <Component {...pageProps} />
      <Toaster />
    </QueryClientProvider>
  )
}
