import { useEffect, useId, useState, type FormEvent } from 'react'
import Field from '@/components/ui/Field'
import { errorMessage } from '@/lib/errors'
import { useDisplayName, useSetDisplayName } from '@/lib/queries'
import { useUI } from '@/lib/store'
import Section from './Section'

export default function NameSection() {
  const id = useId()
  const saved = useDisplayName().data ?? ''
  const save = useSetDisplayName()
  const toast = useUI((s) => s.toast)
  const [name, setName] = useState(saved)
  const [error, setError] = useState<string>()
  useEffect(() => setName(saved), [saved])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(undefined)
    try {
      await save.mutateAsync({ display_name: name })
      toast('Nome salvo.')
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Section id="nome" title="Seu nome">
      <form onSubmit={submit}>
        <Field label="Como o app chama você" htmlFor={id} error={error} hint="Fica só neste aparelho. Pode deixar em branco.">
          <div className="flex gap-2">
            <input id={id} className="fin-input" maxLength={60} autoComplete="given-name" value={name} aria-invalid={!!error || undefined}
              onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="btn-primary tight" disabled={save.isPending || name.trim() === saved}>Salvar</button>
          </div>
        </Field>
      </form>
    </Section>
  )
}
