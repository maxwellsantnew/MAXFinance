import Link from 'next/link'
import { useId, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { MoneyField, toCents, useMoneyText } from '@/components/plans/parts'
import { friendlyDate, plural } from '@/components/plans/logic'
import Modal from '@/components/ui/Modal'
import { errorMessage } from '@/lib/errors'
import { formatCentsForInput, MAX_AMOUNT_CENTS } from '@/lib/money'
import { useUpdateSettings, type FreeUntilPayday } from '@/lib/queries'
import { useUI } from '@/lib/store'
import IncomeButton from './IncomeButton'
import UnconfirmedIncomes from './UnconfirmedIncomes'

function Line({ label, detail, value, strong }: { label: string; detail?: string; value: string; strong?: boolean }) {
  return (
    <li className={strong ? 'sum-line sum-line-strong' : 'sum-line'}>
      <span className="min-w-0">
        <span className="block">{label}</span>
        {detail && <span className="block sum-detail">{detail}</span>}
      </span>
      <span className="sum-value">{value}</span>
    </li>
  )
}

/** Quanto guardar para imprevistos: automático ou um valor escolhido. */
function MarginForm({ free, onDone }: { free: FreeUntilPayday; onDone: () => void }) {
  const id = useId()
  const money = useMoneyText()
  const update = useUpdateSettings()
  const toast = useUI((s) => s.toast)
  const [auto, setAuto] = useState(free.margin_auto)
  const [value, setValue] = useState(free.margin_auto ? '' : formatCentsForInput(free.margin_cents))
  const [error, setError] = useState<string>()

  const save = async () => {
    const cents = toCents(value)
    if (!auto && !(cents >= 0 && cents <= MAX_AMOUNT_CENTS)) {
      setError('Informe um valor, por exemplo 100,00')
      return
    }
    try {
      await update.mutateAsync({ safety_margin_cents: auto ? null : cents })
      toast(auto ? 'Folga automática.' : 'Folga atualizada.')
      onDone()
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <div className="inset space-y-3">
      <div role="radiogroup" aria-label="Folga para imprevistos" className="space-y-1">
        <label className="radio-row">
          <input type="radio" name={id} checked={auto} onChange={() => setAuto(true)} />
          <span>Automática <span className="sum-detail block">5% do que vai vencer, com mínimo de {money(2_000)}.</span></span>
        </label>
        <label className="radio-row">
          <input type="radio" name={id} checked={!auto} onChange={() => setAuto(false)} />
          <span>Escolher um valor</span>
        </label>
      </div>
      {!auto && <MoneyField id={`${id}-v`} label="Folga" value={value} onChange={setValue} error={error} hint="Pode ser zero, se você preferir ver tudo que sobra." />}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>Cancelar</button>
        <button type="button" className="btn-primary" onClick={save} disabled={update.isPending}>Salvar folga</button>
      </div>
    </div>
  )
}

/** A conta inteira do "Livre até o salário", linha por linha. */
export default function FreeExplain({ free, open, onClose }: { free: FreeUntilPayday; open: boolean; onClose: () => void }) {
  const money = useMoneyText()
  const [editing, setEditing] = useState(false)
  const target = free.payday_assumed ? 'o fim do mês' : `${friendlyDate(free.payday)}${free.payday_label ? ` (${free.payday_label})` : ''}`

  return (
    <Modal open={open} onClose={onClose} title="De onde saiu esse valor">
      <p className="text-sm text-soft">
        É o dinheiro que você tem hoje, menos tudo que precisa sair até {target}.
      </p>
      <UnconfirmedIncomes free={free} />

      <ul className="sum">
        <Line label="Dinheiro nas contas" detail="Conta corrente e carteira. Poupança e investimento ficam de fora." value={money(free.spendable_cents)} strong />
        {free.items.map((item) => (
          <Line key={`${item.kind}:${item.id}`} label={item.label} value={`− ${money(item.amount_cents)}`}
            detail={
              item.kind === 'goal' ? 'Combinado para este mês na sua meta'
                : item.kind === 'reserved' ? 'Já tem destino, então não conta como livre'
                  : !item.due_on ? undefined
                    : item.due_on < free.today ? `Atrasada: venceu ${friendlyDate(item.due_on)}`
                      : item.due_on === free.today ? 'Vence hoje'
                        : item.kind === 'scheduled' ? `Já lançado para ${friendlyDate(item.due_on)}` : `Vence ${friendlyDate(item.due_on)}`
            } />
        ))}
        {free.items.length === 0 && <li className="sum-line sum-detail">Nenhuma conta cadastrada vence até lá.</li>}
        <Line label={free.max_cents < 0 ? 'Falta' : 'Sobra'} value={money(Math.abs(free.max_cents))} strong />
        {free.max_cents >= 0 && (
          <>
            <Line label="Folga para imprevistos" detail={free.margin_auto ? 'Calculada pelo app' : 'Escolhida por você'} value={`− ${money(free.margin_cents)}`} />
            <Line label="Livre com folga" value={money(Math.max(0, free.min_cents))}
              detail={`Dividido por ${plural(free.days, 'dia', 'dias')}: ${money(free.per_day_cents)} por dia. Na tela inicial, o valor aparece arredondado para baixo.`} strong />
          </>
        )}
      </ul>

      {editing
        ? <MarginForm free={free} onDone={() => setEditing(false)} />
        : (
          <button type="button" className="btn-ghost w-full flex items-center justify-center gap-2" onClick={() => setEditing(true)}>
            <SlidersHorizontal size={16} aria-hidden /> Mudar a folga
          </button>
        )}

      {free.later_invoices_cents > 0 && (
        <p className="text-sm text-soft">
          <strong>Fora desta conta:</strong> {money(free.later_invoices_cents)} em faturas que vencem {free.payday_assumed ? 'no mês que vem' : 'no dia do salário ou no mês seguinte'}. Esse valor sai do próximo dinheiro que entrar.
        </p>
      )}
      {free.payday_assumed && (
        <div className="inset space-y-3">
          <p className="text-sm text-soft">
            Você ainda não cadastrou uma renda, então a conta vai até o fim do mês. Com a renda cadastrada, ela vai até o dia certo em que o dinheiro cai.
          </p>
          <IncomeButton className="btn-ghost w-full" />
        </div>
      )}
      <p className="field-hint">
        O app só conhece o que está cadastrado. Faltou uma conta? <Link href="/contas" className="text-link">Cadastre em Contas</Link> e o valor muda na hora.
      </p>
    </Modal>
  )
}
