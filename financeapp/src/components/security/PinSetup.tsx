import { useEffect, useRef, useState } from 'react'
import { AppError } from '@/lib/errors'
import PinEntry from './PinEntry'
import { pinProblem } from './pin-problem'

interface Props {
  /** Recebe o PIN já conferido. Um erro lançado aqui aparece na tela. */
  onSubmit: (pin: string) => Promise<void>
  submitLabel?: string
  busyLabel?: string
}

/** Criar um PIN: digitar, repetir e só então entregar. */
export default function PinSetup({ onSubmit, submitLabel = 'Criar PIN', busyLabel = 'Criando…' }: Props) {
  const first = useRef('')
  const [repeat, setRepeat] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => () => { first.current = '' }, [])

  if (!repeat) {
    return (
      <div key="novo" className="sec-stack">
        <div className="sec-pin-head">
          <p className="sec-lead">Escolha de 6 a 12 números. Evite datas de nascimento.</p>
        </div>
        <PinEntry
          submitLabel="Continuar"
          notice={notice}
          onSubmit={async (pin) => {
            const problem = pinProblem(pin)
            if (problem) throw new AppError('validation', problem)
            first.current = pin
            setRepeat(true)
          }}
        />
      </div>
    )
  }
  return (
    <div key="repetir" className="sec-stack">
      <div className="sec-pin-head">
        <p className="sec-pin-title">Digite o mesmo PIN de novo</p>
      </div>
      <PinEntry
        submitLabel={submitLabel}
        busyLabel={busyLabel}
        onSubmit={async (pin) => {
          if (pin !== first.current) {
            first.current = ''
            setNotice('Os dois PINs ficaram diferentes. Comece de novo.')
            setRepeat(false)
            return
          }
          await onSubmit(pin)
        }}
      />
    </div>
  )
}
