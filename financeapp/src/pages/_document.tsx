import { Html, Head, Main, NextScript } from 'next/document'

/**
 * Política de segurança: a página só carrega arquivos do próprio app e não
 * consegue enviar nem buscar nada em outro endereço da internet.
 * ('wasm-unsafe-eval' libera apenas o WebAssembly do Argon2id.)
 */
const CSP = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "font-src 'self'", "connect-src 'self'", "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ')

export default function Document() {
  return (
    <Html lang="pt-BR">
      <Head>
        {/* No modo de desenvolvimento o Next.js precisa de eval e WebSocket. */}
        {process.env.NODE_ENV === 'production' && <meta httpEquiv="Content-Security-Policy" content={CSP} />}
        <meta name="referrer" content="no-referrer" />
        <meta name="theme-color" content="#f9f6ed" />
        {/* Aplica tema e cores antes do primeiro desenho, para a tela não piscar. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-init.js" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="icon" href="/favicon.ico" sizes="32x32" />
        <link rel="icon" href="/icons/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <meta name="application-name" content="MAXFinance" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="MAXFinance" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="format-detection" content="telephone=no" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  )
}
