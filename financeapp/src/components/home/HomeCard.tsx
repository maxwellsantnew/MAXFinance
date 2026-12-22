import Link from 'next/link'
import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

/** Moldura dos blocos do Início: título, conteúdo e um caminho para a tela completa. */
export default function HomeCard({ id, title, href, linkLabel, children }: {
  id: string; title: string; href?: string; linkLabel?: string; children: ReactNode
}) {
  return (
    <section className="glass rounded-2xl home-card" aria-labelledby={`${id}-titulo`}>
      <div className="home-card-head">
        <h2 id={`${id}-titulo`}>{title}</h2>
        {href && (
          <Link href={href} className="more-link" aria-label={`${linkLabel ?? 'Ver tudo'}: ${title}`}>
            {linkLabel ?? 'Ver tudo'}<ChevronRight size={16} aria-hidden />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}
