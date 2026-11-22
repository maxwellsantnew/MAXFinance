import type { AppProps } from 'next/app'
import Head from 'next/head'
import { dmSans, syne } from '@/lib/fonts'
import '../styles/globals.css'

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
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
    </>
  )
}
