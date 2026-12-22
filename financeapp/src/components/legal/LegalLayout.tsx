import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useState, type ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { LogoMark } from '@/components/brand/Logo'
import { CONTROLLER, TERMS_EFFECTIVE_DATE } from '@/lib/legal'

/** Valor preenchido em src/lib/legal.ts, ou null enquanto ainda for o marcador [PREENCHER]. */
const filled = (value: string): string | null => (value.startsWith('[PREENCHER') ? null : value)

/** Responsável pelo app. Não aparece enquanto não houver nome. */
export function ControllerLine() {
  const name = filled(CONTROLLER.name)
  const doc = filled(CONTROLLER.document)
  const email = filled(CONTROLLER.contactEmail)
  if (!name) return null
  return (
    <p>
      Responsável pelo app: {name}{doc ? `, ${doc}` : ''}.
      {email && <> Contato: <a href={`mailto:${email}`} className="underline">{email}</a>.</>}
    </p>
  )
}

export default function LegalLayout({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  const router = useRouter()
  // O endereço em que o app foi aberto diz se a pessoa chegou aqui por dentro dele (volta para onde
  // estava) ou por um link direto (vai para o Início). O tamanho do histórico conta também outros sites.
  const [cameFromApp, setCameFromApp] = useState(false)
  useEffect(() => {
    const opened = performance.getEntriesByType('navigation')[0]?.name
    setCameFromApp(!!opened && !new URL(opened).pathname.startsWith(router.pathname))
  }, [router.pathname])
  const other = router.pathname === '/termos' ? { href: '/privacidade', name: 'Política de Privacidade' } : { href: '/termos', name: 'Termos de Uso' }

  return (
    <div className="legal">
      <Head><title>{`${title} · MAXFinance`}</title></Head>
      <header className="legal-top">
        {cameFromApp
          ? <button type="button" className="link-btn" onClick={() => router.back()}><ChevronLeft size={18} aria-hidden /> Voltar</button>
          : <Link href="/" className="link-btn"><ChevronLeft size={18} aria-hidden /> Voltar para o app</Link>}
        <LogoMark size={28} />
      </header>
      <main className="legal-main">
        <h1>{title}</h1>
        <p className="legal-date">Em vigor desde {TERMS_EFFECTIVE_DATE}</p>
        <p className="legal-summary">{summary}</p>
        <div className="legal-text">{children}</div>
        <footer className="legal-foot">
          <Link href={other.href} className="link-btn">Ler também: {other.name}</Link>
        </footer>
      </main>
    </div>
  )
}
