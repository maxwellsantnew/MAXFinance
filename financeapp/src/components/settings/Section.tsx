import type { ReactNode } from 'react'

/** Cartão de uma parte das Configurações. O `id` é o destino do índice. */
export default function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={id} className="glass rounded-2xl p-4 set-section" aria-labelledby={`${id}-titulo`}>
      <div>
        <h2 id={`${id}-titulo`} className="section-title">{title}</h2>
        {intro && <p className="set-intro">{intro}</p>}
      </div>
      {children}
    </section>
  )
}
