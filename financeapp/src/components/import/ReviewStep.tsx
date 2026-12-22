import { useCallback, useId, useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import Notice from '@/components/security/Notice'
import Switch from '@/components/settings/Switch'
import Field from '@/components/ui/Field'
import SourceSelect, { type Source } from '@/components/ui/SourceSelect'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, type Category } from '@/lib/categories'
import { formatDateBR } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { useAccounts, useCards, useChange, useMoney } from '@/lib/queries'
import { useUI } from '@/lib/store'
import { useVaultState } from '@/lib/vault/client'
import type { ImportSummary } from './ImportDone'
import ImportRow from './ImportRow'
import type { Statement } from './ImportView'
import { buildReview, runImport, shouldInvert, type ReviewRow } from './review'

type Show = 'all' | 'on' | 'off'
/** Um extrato pode ter milhares de linhas: mostra aos poucos para não travar. */
const STEP = 50

const count = (n: number, one: string, many: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`

export default function ReviewStep({ statement, onDone, onBack }: { statement: Statement; onDone: (s: ImportSummary) => void; onBack: () => void }) {
  const id = useId()
  const data = useVaultState().data
  const accounts = useAccounts().data ?? []
  const cards = useCards().data ?? []
  const money = useMoney()
  const toast = useUI((s) => s.toast)
  const save = useChange(runImport)
  const [target, setTarget] = useState<Source>(statement.target)
  /** `null` = o app decide. */
  const [flip, setFlip] = useState<boolean | null>(null)
  const [marks, setMarks] = useState(new Map<string, boolean>())
  const [categories, setCategories] = useState(new Map<string, Category>())
  const [show, setShow] = useState<Show>('all')
  const [limit, setLimit] = useState(STEP)

  const invert = flip ?? shouldInvert(statement.rows, target)
  const rows = useMemo(
    () => (data && target ? buildReview(data, statement.rows, target, invert).sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)) : []),
    [data, statement.rows, target, invert],
  )
  const isOn = (r: ReviewRow) => r.status !== 'duplicate' && (marks.get(r.key) ?? r.status === 'new')
  // Categoria escolhida só vale se ainda combina com o sinal (gasto ou entrada).
  const categoryOf = (r: ReviewRow) => {
    const picked = categories.get(r.key)
    const allowed: readonly Category[] = r.signed_cents > 0 ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
    return picked && allowed.includes(picked) ? picked : r.category
  }
  const selected = rows.filter(isOn)
  const existing = rows.filter((r) => r.status === 'duplicate').length
  const doubtful = rows.filter((r) => r.status === 'similar' || r.status === 'invoice').length
  const totals = selected.reduce((a, r) => ({ ...a, [r.signed_cents > 0 ? 'in' : 'out']: a[r.signed_cents > 0 ? 'in' : 'out'] + Math.abs(r.signed_cents) }), { in: 0, out: 0 })
  const shown = rows.filter((r) => show === 'all' || isOn(r) === (show === 'on'))

  const onCheck = useCallback((key: string, on: boolean) => setMarks((m) => new Map(m).set(key, on)), [])
  const onCategory = useCallback((key: string, category: Category) => setCategories((m) => new Map(m).set(key, category)), [])
  const changeTarget = (next: Source) => { setTarget(next); setFlip(null); setMarks(new Map()); setLimit(STEP) }
  const markAll = (on: boolean) => setMarks(new Map(rows.map((r) => [r.key, on])))

  const submit = async () => {
    if (!target || selected.length === 0) return
    try {
      const ids = await save.mutateAsync({ target, invert, rows: selected.map((r) => ({ key: r.key, occurred_on: r.occurred_on, amount_cents: r.amount_cents, description: r.description, category: categoryOf(r) })) })
      onDone({
        ids, card: target.kind === 'card', name: [...accounts, ...cards].find((s) => s.id === target.id)?.name ?? '',
        first: selected[selected.length - 1].occurred_on, last: selected[0].occurred_on, skipped: rows.length - ids.length,
      })
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <>
      <section className="glass rounded-2xl p-4 space-y-4">
        <div className="flex items-center gap-3">
          <span className="row-icon" aria-hidden><FileText size={18} /></span>
          <p className="flex-1 min-w-0 text-sm font-medium break-words">{statement.name}<span className="block text-xs font-normal text-muted">{count(statement.rows.length, 'lançamento', 'lançamentos')}</span></p>
          <button type="button" className="link-btn" onClick={onBack}>Trocar</button>
        </div>
        <Field label="De qual conta ou cartão é este arquivo?" htmlFor={`${id}-alvo`}>
          <SourceSelect id={`${id}-alvo`} value={target} onChange={changeTarget} accounts={accounts} cards={cards} />
        </Field>
        {target && (target.kind === 'card' || invert) && (
          <Switch checked={invert} onChange={setFlip}>
            <span className="block text-sm font-medium">Trocar o sinal dos valores</span>
            <span className="block text-xs text-muted">Ligue se as compras aparecerem como entrada. Muita fatura vem assim.</span>
          </Switch>
        )}
      </section>

      {target && (
        <>
          <section className="glass rounded-2xl p-4 space-y-3" aria-label="Resumo do arquivo">
            <p className="font-bold">
              {count(rows.length, 'lançamento', 'lançamentos')}: {count(rows.length - existing - doubtful, 'novo', 'novos')}
              {existing > 0 && `, ${count(existing, 'já existe', 'já existem')}`}
              {doubtful > 0 && `, ${count(doubtful, 'para conferir', 'para conferir')}`}
            </p>
            <p className="text-sm text-soft" aria-live="polite">
              {selected.length === 0 ? 'Nada marcado para importar.' : `Marcados: saem ${money(totals.out)} e entram ${money(totals.in)}.`}
            </p>
            {doubtful > 0 && (
              <Notice kind="warning">
                {doubtful === 1 ? 'Um lançamento ficou desmarcado porque pode' : 'Alguns ficaram desmarcados porque podem'} repetir algo que já está no app. O motivo aparece na lista. Marque se for mesmo novo.
              </Notice>
            )}
          </section>

          <section aria-label="Lançamentos do arquivo">
            <div className="import-tools">
              <select className="fin-select compact" aria-label="Quais mostrar" value={show} onChange={(e) => { setShow(e.target.value as Show); setLimit(STEP) }}>
                <option value="all">Todos ({rows.length})</option>
                <option value="on">Marcados ({selected.length})</option>
                <option value="off">Desmarcados ({rows.length - selected.length})</option>
              </select>
              <button type="button" className="link-btn" onClick={() => markAll(selected.length === 0)}>{selected.length === 0 ? 'Marcar todos' : 'Desmarcar todos'}</button>
            </div>
            <ul className="glass rounded-2xl list">
              {shown.slice(0, limit).map((r) => (
                <ImportRow key={r.key} row={r} checked={isOn(r)} category={categoryOf(r)} money={money} onCheck={onCheck} onCategory={onCategory} />
              ))}
              {shown.length === 0 && <li className="p-4 text-sm text-muted">Nenhum lançamento aqui.</li>}
            </ul>
            {shown.length > limit && (
              <button type="button" className="btn-ghost w-full mt-3" onClick={() => setLimit((n) => n + STEP)}>
                Mostrar mais {Math.min(STEP, shown.length - limit)} de {(shown.length - limit).toLocaleString('pt-BR')} que faltam
              </button>
            )}
          </section>

          <div className="import-bar">
            <button type="button" className="btn-primary w-full" onClick={submit} disabled={selected.length === 0 || save.isPending}>
              {save.isPending ? 'Gravando…' : selected.length === 0 ? 'Marque o que importar' : `Importar ${count(selected.length, 'lançamento', 'lançamentos')}`}
            </button>
          </div>
        </>
      )}
    </>
  )
}
