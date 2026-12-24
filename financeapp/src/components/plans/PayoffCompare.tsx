import { useId, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { useDebts, usePayoffPlans } from '@/lib/queries'
import type { PayoffPlan } from '@/lib/engine/planning'
import { durationText, plural } from './logic'
import { MoneyField, toCents, useMoneyText } from './parts'

function Plan({ title, plan, target, best }: { title: string; plan: PayoffPlan; target?: string; best: string | null }) {
  const money = useMoneyText()
  return (
    <div className={best ? 'plan-card plan-card-best' : 'plan-card'}>
      <h4>{title}</h4>
      {plan.finished ? (
        <>
          <p className="plan-time">{durationText(plan.months)}</p>
          <p className="card-lead">{money(plan.interest_cents)} de juros no caminho</p>
        </>
      ) : <p className="card-lead">Com esse valor as dívidas não acabam: os juros crescem mais do que você paga.</p>}
      {target && plan.finished && <p className="plan-target">O dinheiro a mais vai primeiro para <strong>{target}</strong>.</p>}
      {best && <p className="plan-best"><CircleCheck size={16} aria-hidden />{best}</p>}
    </div>
  )
}

/** "E se eu pagar um pouco a mais por mês?": as duas ordens clássicas, em palavras simples. */
export default function PayoffCompare() {
  const id = useId()
  const money = useMoneyText()
  const [text, setText] = useState('100')
  const cents = toCents(text)
  const extra = Number.isFinite(cents) && cents > 0 ? cents : 0
  const base = usePayoffPlans(0).data
  const plans = usePayoffPlans(extra).data
  const debts = (useDebts().data ?? []).filter((d) => d.balance_cents > 0 && !d.archived)
  if (!base || !plans || debts.length === 0) return null

  // Mesmos critérios de desempate do motor.
  const [costly] = [...debts].sort((a, b) => b.monthly_rate_bp - a.monthly_rate_bp || a.balance_cents - b.balance_cents)
  const [smallest] = [...debts].sort((a, b) => a.balance_cents - b.balance_cents || b.monthly_rate_bp - a.monthly_rate_bp)
  const { avalanche, snowball } = plans
  const single = debts.length === 1
  const saved = base.avalanche.interest_cents - avalanche.interest_cents
  const sooner = base.avalanche.months - avalanche.months
  const cheaper = snowball.interest_cents - avalanche.interest_cents
  const same = costly.id === smallest.id && cheaper === 0

  return (
    <section className="glass rounded-2xl p-5 space-y-4" aria-labelledby="pagar-mais">
      <div>
        <h3 id="pagar-mais" className="card-title">E se eu pagar um pouco a mais por mês?</h3>
        <p className="card-lead">{single ? 'Além da parcela normal, todo mês, até acabar.' : 'Além das parcelas normais. Quando uma dívida acaba, a parcela dela ajuda a pagar a próxima.'}</p>
      </div>
      <MoneyField id={`${id}-extra`} label="Valor extra por mês" value={text} onChange={setText} />
      {single || same ? (
        <div className="plan-list" aria-live="polite">
          <Plan title={extra > 0 ? `Pagando ${money(extra)} a mais` : 'Só com a parcela normal'} plan={avalanche} target={single ? undefined : costly.name}
            best={extra > 0 && avalanche.finished && base.avalanche.finished && (saved > 0 || sooner > 0)
              ? `Acaba ${sooner > 0 ? `${plural(sooner, 'mês', 'meses')} antes` : 'no mesmo mês'}${saved > 0 ? ` e economiza ${money(saved)} de juros` : ''}`
              : null} />
          {!single && <p className="card-lead">Aqui a escolha é fácil: {costly.name} tem o juro mais alto e também é a menor.</p>}
        </div>
      ) : (
        <div className="plan-list" aria-live="polite">
          <Plan title="Começar pela dívida com juro mais alto" plan={avalanche} target={costly.name} best={cheaper > 0 ? `Paga ${money(cheaper)} a menos de juros` : null} />
          <Plan title="Começar pela menor dívida" plan={snowball} target={smallest.name} best={cheaper < 0 ? `Paga ${money(-cheaper)} a menos de juros` : null} />
          <p className="card-lead">
            A primeira costuma gastar menos. A segunda costuma tirar logo uma dívida da frente, o que anima a continuar. As duas funcionam: escolha a que você consegue seguir.
          </p>
        </div>
      )}
    </section>
  )
}
