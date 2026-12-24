import { useState } from 'react'
import Notice from '@/components/security/Notice'
import type { UnreadLine } from '@/lib/engine/importers'
import { useSettings } from '@/lib/queries'

const STEP = 50

/** O que o app não conseguiu ler, com o texto original, para conferir antes de importar. `asking`: falta responder como são os valores. */
export default function UnreadLines({ lines, asking }: { lines: UnreadLine[]; asking: boolean }) {
  const hidden = useSettings().data?.hide_values ?? false
  const [limit, setLimit] = useState(STEP)
  const number = (n: number) => n.toLocaleString('pt-BR')
  return (
    <section className="glass rounded-2xl p-4 space-y-2" aria-label="Linhas não lidas">
      <Notice kind="warning">
        <strong>{lines.length === 1 ? '1 linha não foi lida' : `${number(lines.length)} linhas não foram lidas`}.</strong>{' '}
        {asking ? 'Responda à pergunta acima para o app ler o que falta.' : lines.length === 1 ? 'Ela não vai entrar. Se for uma compra ou um pagamento, lance à mão depois.' : 'Elas não vão entrar. Se alguma for uma compra ou um pagamento, lance à mão depois.'}
      </Notice>
      <details className="disclosure">
        <summary>{lines.length === 1 ? 'Ver a linha' : 'Ver as linhas'}</summary>
        <ul className="list">
          {lines.slice(0, limit).map((l) => (
            <li key={l.line} className="py-3 text-sm">
              <span className="block text-xs text-muted">Linha {number(l.line)}. {l.reason}</span>
              <span className="block break-words">{hidden ? l.text.replace(/\d/g, '•') : l.text}</span>
            </li>
          ))}
        </ul>
        {lines.length > limit && (
          <button type="button" className="btn-ghost w-full" onClick={() => setLimit((n) => n + STEP)}>Mostrar mais {number(Math.min(STEP, lines.length - limit))}</button>
        )}
      </details>
    </section>
  )
}
