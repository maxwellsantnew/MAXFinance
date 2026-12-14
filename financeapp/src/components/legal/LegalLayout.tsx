import Head from 'next/head'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { CONTROLLER, TERMS_EFFECTIVE_DATE } from '@/lib/legal'

/** Valor preenchido em src/lib/legal.ts, ou null enquanto ainda for o marcador [PREENCHER]. */
export function filled(value: string): string | null {
  return value.startsWith('[PREENCHER') ? null : value
}

export function ControllerLine() {
  const name = filled(CONTROLLER.name)
  const doc = filled(CONTROLLER.document)
  const email = filled(CONTROLLER.contactEmail)
  return (
    <p>
      Responsável (controlador dos dados): {name ?? 'o desenvolvedor do MAXFinance'}
      {doc ? `, ${doc}` : ''}.{' '}
      {email ? (
        <>Contato para privacidade: <a href={`mailto:${email}`} className="underline">{email}</a>.</>
      ) : (
        <>Para falar sobre seus dados, use a tela Configurações do app.</>
      )}
    </p>
  )
}

export default function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="legal-page">
      <Head><title>{`${title} · MAXFinance`}</title></Head>
      <main className="legal-card glass">
        <Link href="/" className="text-sm underline">← Voltar ao app</Link>
        <h1 className="text-2xl font-bold gradient-text" style={{ fontFamily: 'var(--font-display)' }}>{title}</h1>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>Em vigor desde {TERMS_EFFECTIVE_DATE}.</p>
        <div className="legal-body">{children}</div>
        <footer className="text-sm flex gap-3" style={{ color: 'var(--text-secondary)' }}>
          <Link href="/termos" className="underline">Termos de uso</Link>
          <Link href="/privacidade" className="underline">Política de privacidade</Link>
        </footer>
      </main>
    </div>
  )
}
