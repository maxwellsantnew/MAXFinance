import { useId } from 'react'
import type { Decimal, StatementFile } from '@/lib/engine/importers'
import { useMoney, useSettings } from '@/lib/queries'

interface Props {
  ask: NonNullable<StatementFile['ask']>
  value: Decimal | undefined
  onChoose: (decimal: Decimal) => void
}

/** "10.125" pode ser dez reais ou dez mil. O app não adivinha: pergunta. */
export default function DecimalQuestion({ ask, value, onChoose }: Props) {
  const id = useId()
  const money = useMoney()
  const hidden = useSettings().data?.hide_values ?? false
  const mark = ask.example.includes('.') ? '.' : ','
  const sign = mark === '.' ? 'o ponto' : 'a vírgula'
  // Com os valores escondidos, as duas respostas ficariam iguais: explica com palavras.
  const label = (decimal: Decimal, cents: number) => (hidden ? (decimal === mark ? 'Os centavos' : 'Os milhares') : money(cents))
  return (
    <section className="glass rounded-2xl p-4 space-y-3" aria-labelledby={id}>
      <h2 id={id} className="font-bold">{hidden ? `Nos valores deste arquivo, ${sign} separa o quê?` : `Neste arquivo, quanto é ${ask.example}?`}</h2>
      <p className="text-sm text-soft">O arquivo não deixa claro. Confira no app do banco e toque na resposta certa.</p>
      <div className="grid grid-cols-2 gap-2">
        {ask.options.map(({ decimal, cents }) => (
          <button key={decimal} type="button" className="pick text-base font-semibold" aria-pressed={value === decimal} onClick={() => onChoose(decimal)}>{label(decimal, cents)}</button>
        ))}
      </div>
    </section>
  )
}
