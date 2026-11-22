import Head from 'next/head'
import Link from 'next/link'
import type { ReactNode } from 'react'

export default function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="auth-page">
      <Head><title>{`${title} · FinanceAI`}</title></Head>
      <div className="ambient" aria-hidden />
      <main className="auth-card glass animate-slide-up">
        <div className="text-center space-y-2 mb-6">
          <div className="text-4xl" aria-hidden>💎</div>
          <h1 className="text-2xl font-bold gradient-text" style={{ fontFamily: 'var(--font-display)' }}>{title}</h1>
          {subtitle && <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>{subtitle}</p>}
        </div>
        {children}
      </main>
      <footer className="auth-footer">
        <Link href="/privacidade">Privacidade</Link>
        <span aria-hidden>·</span>
        <Link href="/termos">Termos de uso</Link>
      </footer>
    </div>
  )
}
