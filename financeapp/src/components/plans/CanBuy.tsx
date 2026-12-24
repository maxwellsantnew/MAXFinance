import Link from 'next/link'
import { useCallback, useId, useState } from 'react'
import { CalendarClock, CircleCheck, CircleX, CreditCard, Layers, Minus, Plus, TriangleAlert, Wallet } from 'lucide-react'
import IncomeButton from '@/components/home/IncomeButton'
import UnconfirmedIncomes from '@/components/home/UnconfirmedIncomes'
import { aboutEach } from '@/components/transactions/installments'
import Field from '@/components/ui/Field'
import SourceSelect, { type Source } from '@/components/ui/SourceSelect'
import { monthLabel } from '@/lib/dates'
import { MAX_AMOUNT_CENTS } from '@/lib/money'
import { useAccounts, useCanBuy, useCards, useFreeUntilPayday, type PurchaseResult, type PurchaseTest } from '@/lib/queries'
import BalanceChart from './BalanceChart'
import { answerWithoutIncome, inMonth, purchaseAnswer } from './logic'
import { EmptyState, MoneyField, SectionHead, toCents, useMoneyText } from './parts'
import RegisterPurchase from './RegisterPurchase'

const MAX = 48
const QUICK = [1, 3, 6, 10, 12]
const ICONS = { positive: CircleCheck, warning: TriangleAlert, negative: CircleX, neutral: Wallet }

function InstallmentStepper({ id, value, onChange }: { id: string; value: number; onChange: (n: number) => void }) {
  const set = (n: number) => onChange(Math.min(MAX, Math.max(1, n)))
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="field-label">Em quantas vezes?</p>
      <div className="stepper">
        <button type="button" className="icon-btn" onClick={() => set(value - 1)} disabled={value <= 1} aria-label="Menos uma parcela"><Minus size={18} aria-hidden /></button>
        <output aria-live="polite">{value === 1 ? 'À vista' : `${value} vezes`}</output>
        <button type="button" className="icon-btn" onClick={() => set(value + 1)} disabled={value >= MAX} aria-label="Mais uma parcela"><Plus size={18} aria-hidden /></button>
      </div>
      <div className="quick">
        {QUICK.map((n) => <button key={n} type="button" className="chip" aria-pressed={value === n} onClick={() => set(n)}>{n === 1 ? 'À vista' : `${n}x`}</button>)}
      </div>
    </div>
  )
}

/** O que ajuda a caber: esperar, parcelar mais ou olhar o limite do cartão. */
function Hints({ result, test, onInstallments }: { result: PurchaseResult; test: PurchaseTest; onInstallments: (n: number) => void }) {
  const money = useMoneyText()
  const card = useCards().data?.find((c) => c.id === test.card_id)
  const more = result.fits_with_installments
  return (
    <ul className="hints">
      {result.already_short_month && (
        <li><TriangleAlert size={18} className="text-warning" aria-hidden /><span>Mesmo sem esta compra, já falta dinheiro {inMonth(result.already_short_month)}. Vale olhar esse mês primeiro.</span></li>
      )}
      {result.over_card_limit && card && (
        <li><CreditCard size={18} className="text-warning" aria-hidden /><span>O limite livre do {card.name} é {money(Math.max(0, card.available_cents))}, menor que o valor da compra. O banco pode recusar.</span></li>
      )}
      {result.fits_from && (
        <li><CalendarClock size={18} className="text-accent" aria-hidden /><span>Se você esperar, cabe com folga a partir de <strong>{monthLabel(result.fits_from, 'long')}</strong>.</span></li>
      )}
      {more && (
        <li>
          <Layers size={18} className="text-accent" aria-hidden />
          <span>Em <strong>{more} vezes de {aboutEach(test.total_cents, more, money)}</strong> cabe com folga, se a loja não cobrar juros.
            <button type="button" className="text-link" onClick={() => onInstallments(more)}>Testar em {more} vezes</button></span>
        </li>
      )}
      {result.verdict !== 'cabe' && !result.fits_from && !more && (
        <li><CalendarClock size={18} className="text-accent" aria-hidden /><span>Nos próximos 12 meses não aparece um mês em que caiba com folga. Um valor menor muda essa resposta: experimente acima.</span></li>
      )}
    </ul>
  )
}

function Result({ test, result, onInstallments, onRegister }: {
  test: PurchaseTest; result: PurchaseResult; onInstallments: (n: number) => void; onRegister: () => void
}) {
  const money = useMoneyText()
  const free = useFreeUntilPayday().data
  if (!free) return null
  const answer = result.has_income ? purchaseAnswer(result, free.margin_cents, money) : answerWithoutIncome(result.installment_cents, free, money)
  const Icon = ICONS[answer.tone]
  const usual = result.months[1]?.variable_cents ?? 0
  return (
    <>
      <section className={`verdict verdict-${answer.tone}`} aria-live="polite" aria-labelledby="resposta">
        <p className="verdict-title" id="resposta"><Icon size={30} aria-hidden />{answer.title}</p>
        <p>{answer.reason}</p>
        {test.installments > 1 && (
          <p className="verdict-detail">{test.installments} parcelas de {aboutEach(test.total_cents, test.installments, money)}, de {monthLabel(result.first_month, 'long')} a {monthLabel(result.last_month, 'long')}.</p>
        )}
      </section>
      {!result.has_income && (
        <>
          <IncomeButton className="btn-primary w-full" />
          <p className="fine-print">Se a sua renda varia, cadastre o valor de um mês fraco. Assim a resposta fica do lado seguro.</p>
          <button type="button" className="btn-ghost w-full" onClick={onRegister}>Registrar esta compra</button>
        </>
      )}
      {result.has_income && (
        <>
          {result.verdict !== 'cabe' && <UnconfirmedIncomes free={free} />}
          <Hints result={result} test={test} onInstallments={onInstallments} />
          <button type="button" className={result.verdict === 'nao_cabe' ? 'btn-ghost w-full' : 'btn-primary w-full'} onClick={onRegister}>Registrar esta compra</button>
          <BalanceChart months={result.months} />
          <div className="fine-print">
            <p><strong>É uma estimativa.</strong> Ela usa o que está cadastrado: dinheiro nas contas do dia a dia, rendas e contas fixas, faturas, dívidas e metas.</p>
            <p>{result.has_history
              ? `Também desconta ${money(usual)} por mês de outros gastos, que é a sua média dos últimos meses.`
              : 'Ainda não há um mês completo de gastos, então mercado, transporte e outros gastos do dia a dia não entraram na conta.'} Se algo mudar, a resposta muda junto.</p>
          </div>
        </>
      )}
    </>
  )
}

export default function CanBuy() {
  const ids = useId()
  const accounts = useAccounts().data ?? []
  const cards = useCards().data ?? []
  const [amount, setAmount] = useState('')
  const [chosen, setChosen] = useState<Source>(null)
  const [installments, setInstallments] = useState(1)
  const [registering, setRegistering] = useState(false)
  const closeRegister = useCallback(() => setRegistering(false), [])
  const reset = useCallback(() => { setRegistering(false); setAmount(''); setInstallments(1) }, [])

  // Sem escolha, usa o cartão (é onde a dúvida costuma aparecer) ou a primeira conta.
  const card = cards.find((c) => !c.archived)
  const account = accounts.find((a) => !a.archived)
  const source: Source = chosen ?? (card ? { kind: 'card', id: card.id } : account ? { kind: 'account', id: account.id } : null)

  const cents = toCents(amount)
  const valid = cents > 0 && cents <= MAX_AMOUNT_CENTS && cents >= installments
  const test: PurchaseTest | null = valid && source ? { total_cents: cents, installments, card_id: source.kind === 'card' ? source.id : null } : null
  const result = useCanBuy(test).data
  const typed = amount.trim() !== ''

  if (!account) {
    return (
      <EmptyState icon={<Wallet size={26} />} title="Primeiro, uma conta"
        action={<Link href="/bancos" className="btn-primary btn-link">Cadastrar conta</Link>}>
        Para responder se uma compra cabe, o app precisa saber quanto dinheiro você tem hoje.
      </EmptyState>
    )
  }

  return (
    <div className="buy">
      <div className="space-y-4">
        <SectionHead title="Posso comprar?">Diga o preço e como vai pagar. A resposta olha os próximos meses, não só o saldo de hoje.</SectionHead>
        <div className="glass rounded-2xl p-5 space-y-5">
          <MoneyField id={`${ids}-valor`} label="Quanto custa, no total?" value={amount} onChange={setAmount} big
            error={typed && !valid ? 'Informe um valor, por exemplo 1.200,00' : undefined} />
          <Field label="Como vai pagar?" htmlFor={`${ids}-origem`}>
            <SourceSelect id={`${ids}-origem`} value={source} onChange={setChosen} accounts={accounts} cards={cards} />
          </Field>
          <InstallmentStepper id={`${ids}-vezes`} value={installments} onChange={setInstallments} />
          {source?.kind === 'account' && installments > 1 && (
            <p className="field-hint">Fora do cartão: uma parcela sai da conta hoje e as outras, uma por mês, como em um carnê.</p>
          )}
        </div>
      </div>
      <div className="space-y-4">
        {test && result && source
          ? <Result test={test} result={result} onInstallments={setInstallments} onRegister={() => setRegistering(true)} />
          : (
            <div className="buy-waiting">
              <ShoppingHint />
            </div>
          )}
      </div>
      {test && result && source && (
        <RegisterPurchase open={registering} onClose={closeRegister} onDone={reset} test={test} source={source} firstMonth={result.first_month} />
      )}
    </div>
  )
}

function ShoppingHint() {
  const money = useMoneyText()
  const free = useFreeUntilPayday().data
  if (!free) return null
  return (
    <>
      <p>A resposta aparece aqui assim que você digitar o valor.</p>
      {free.status === 'ok' && <p>Hoje você tem <strong>{money(free.range.low)}</strong> livres {free.payday_assumed ? 'até o fim do mês' : 'até o salário'}.</p>}
    </>
  )
}
