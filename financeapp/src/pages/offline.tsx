import Head from 'next/head'

/** Mostrada pelo service worker quando não há conexão. Não exibe dados do usuário. */
export default function OfflinePage() {
  return (
    <div className="auth-page">
      <Head><title>Sem conexão · FinanceAI</title></Head>
      <main className="auth-card glass text-center space-y-4">
        <div className="text-5xl" aria-hidden>📡</div>
        <h1 className="text-2xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>Você está offline</h1>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Seus dados ficam guardados com segurança na sua conta. No navegador, nada é salvo neste aparelho;
          no app de celular, as telas que você já abriu com internet também funcionam offline. Conecte-se para
          continuar.
        </p>
        <button type="button" className="btn-primary w-full" onClick={() => window.location.reload()}>
          Tentar de novo
        </button>
      </main>
    </div>
  )
}
