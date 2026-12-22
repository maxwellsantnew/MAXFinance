import { CATEGORY_ICONS, type Category } from '@/lib/categories'

interface Props {
  categories: readonly Category[]
  value: string
  onChange: (category: Category) => void
  error?: string
  hint?: string
}

export default function CategoryPicker({ categories, value, onChange, error, hint }: Props) {
  return (
    <fieldset aria-invalid={!!error || undefined}>
      <legend className="field-label">Categoria</legend>
      <div className="cat-grid">
        {categories.map((c) => (
          <button key={c} type="button" className="cat-item" aria-pressed={value === c} onClick={() => onChange(c)}>
            <span className="text-lg leading-none" aria-hidden>{CATEGORY_ICONS[c]}</span>
            <span>{c}</span>
          </button>
        ))}
      </div>
      {error ? <p role="alert" className="field-error">{error}</p> : <p className="field-hint" aria-live="polite">{hint}</p>}
    </fieldset>
  )
}
