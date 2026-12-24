import Link from 'next/link'
import { useId, useState } from 'react'
import { LockKeyhole, Smartphone, UserX } from 'lucide-react'
import { LogoMark, LogoName } from '@/components/brand/Logo'
import Field from '@/components/ui/Field'
import { INSTITUTIONS } from '@/lib/categories'
import { todayLocal } from '@/lib/dates'
import { emptyData, type VaultData } from '@/lib/engine/schema'
import { AppError, errorMessage } from '@/lib/errors'
import { getVault } from '@/lib/vault/client'
import { isVaultError, VaultError } from '@/lib/vault/errors'
import { addFirstAccount, addFirstIncome, buildFirstData, needsReceivedAnswer, type AccountAnswer, type IncomeAnswer } from './first-data'
import GateStep from './GateStep'
import ProtectSteps from './ProtectSteps'
import RestoreSteps from './RestoreSteps'

type Step = 'welcome' | 'name' | 'account' | 'income' | 'protect' | 'backup' | 'online'
type Errors = Record<string, string>
const TOTAL = 4

/** Grava os primeiros dados. Se outra janela já começou, explica em vez de sobrescrever. */
async function create(data: VaultData) {
  try {
    await getVault().create(data)
  } catch (e) {
    if (isVaultError(e, 'conflict')) throw new VaultError('conflict', 'O MAXFinance já foi iniciado em outra janela deste aparelho. Feche esta e use a outra.')
    throw e
  }
}

/** Roda a mesma validação de gravar e devolve os problemas por campo. */
function problems(run: () => void): Errors {
  try {
    run()
    return {}
  } catch (e) {
    return e instanceof AppError && e.fields ? e.fields : { _: errorMessage(e) }
  }
}

const moneyOnly = (text: string) => text.replace(/[^0-9.,]/g, '')

function Welcome({ go }: { go: (step: Step) => void }) {
  return (
    <main className="gate-flow">
      <div className="gate-panel gate-welcome">
        <div className="gate-hero">
          <LogoMark size={84} />
          <LogoName className="gate-hero-name" />
          <h1>Seu dinheiro organizado, só com você</h1>
          <p className="sec-lead">Veja quanto dá para gastar até o próximo salário, sem internet e sem contar nada para ninguém.</p>
        </div>
        <ul className="gate-points">
          <li><UserX size={20} aria-hidden /><span><strong>Sem cadastro</strong>Não pede e-mail, senha nem conta do banco.</span></li>
          <li><Smartphone size={20} aria-hidden /><span><strong>Só neste aparelho</strong>Seus dados não são enviados para lugar nenhum.</span></li>
          <li><LockKeyhole size={20} aria-hidden /><span><strong>Guardado com criptografia</strong>Fora do app, o arquivo com seus dados não pode ser lido.</span></li>
        </ul>
        <div className="gate-actions">
          <button type="button" className="btn-primary sec-wide gate-big" onClick={() => go('name')}>Começar</button>
          <div className="gate-more">
            <button type="button" className="gate-link" onClick={() => go('backup')}>Já tenho uma cópia de segurança</button>
            <button type="button" className="gate-link" onClick={() => go('online')}>Usava a versão com login</button>
          </div>
          <p className="gate-legal"><Link href="/privacidade">Privacidade</Link><span aria-hidden>·</span><Link href="/termos">Termos de uso</Link></p>
        </div>
      </div>
    </main>
  )
}

export default function Onboarding() {
  const id = useId()
  const [step, setStep] = useState<Step>('welcome')
  const [name, setName] = useState('')
  const [account, setAccount] = useState<AccountAnswer>({ institution: null, name: '', balance: '', negative: false })
  const [income, setIncome] = useState<IncomeAnswer>({ name: 'Salário', amount: '', day: '', alreadyReceived: true })
  const [withIncome, setWithIncome] = useState(false)
  const [errors, setErrors] = useState<Errors>({})

  const go = (next: Step) => { setErrors({}); setStep(next) }
  const editAccount = (patch: Partial<AccountAnswer>) => { setErrors({}); setAccount((a) => ({ ...a, ...patch })) }
  const editIncome = (patch: Partial<IncomeAnswer>) => { setErrors({}); setIncome((i) => ({ ...i, ...patch })) }

  const pickInstitution = (key: string) => {
    // Só troca o nome se a pessoa ainda não escreveu um próprio.
    const automatic = !account.name.trim() || Object.values(INSTITUTIONS).some((i) => i.label === account.name)
    editAccount({ institution: key, ...(automatic && { name: key === 'outros' ? '' : INSTITUTIONS[key].label }) })
  }
  const finishAccount = () => {
    const found = problems(() => { addFirstAccount(emptyData(), account) })
    if (Object.keys(found).length > 0) return setErrors(found)
    go('income')
  }
  const finishIncome = () => {
    const found = problems(() => {
      const draft = emptyData()
      addFirstIncome(draft, income, addFirstAccount(draft, account).id)
    })
    if (Object.keys(found).length > 0) return setErrors(found)
    setWithIncome(true)
    go('protect')
  }
  const field = (key: string) => ({ 'aria-invalid': !!errors[key] || undefined, 'aria-describedby': errors[key] ? `${id}-${key}-error` : undefined })

  if (step === 'welcome') return <Welcome go={go} />
  if (step === 'backup' || step === 'online') return <RestoreSteps source={step} onBack={() => go('welcome')} save={create} />
  if (step === 'name') {
    return (
      <GateStep key="nome" title="Como você se chama?" lead="Aparece só aqui, para o app falar com você pelo nome." step={{ now: 1, total: TOTAL }}
        onBack={() => go('welcome')} onSubmit={() => go('account')}
        actions={<button type="submit" className="btn-primary sec-wide">{name.trim() ? 'Continuar' : 'Continuar sem nome'}</button>}>
        <Field label="Seu nome ou apelido (opcional)" htmlFor={`${id}-nome`}>
          <input id={`${id}-nome`} className="fin-input" value={name} maxLength={60} autoComplete="given-name" enterKeyHint="next" onChange={(e) => setName(e.target.value)} />
        </Field>
      </GateStep>
    )
  }
  if (step === 'account') {
    return (
      <GateStep key="conta" title="Onde está seu dinheiro?" lead="Comece pela conta que você mais usa. Depois dá para cadastrar as outras." step={{ now: 2, total: TOTAL }}
        onBack={() => go('name')} onSubmit={finishAccount} actions={<button type="submit" className="btn-primary sec-wide">Continuar</button>}>
        <fieldset>
          <legend className="field-label">Banco ou carteira</legend>
          <div className="gate-banks">
            {Object.entries(INSTITUTIONS).map(([key, info]) => (
              <button key={key} type="button" className="gate-bank" aria-pressed={account.institution === key} onClick={() => pickInstitution(key)}>
                <span aria-hidden>{info.icon}</span>{info.label}
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="Nome da conta" htmlFor={`${id}-name`} error={errors.name && 'Escolha um banco acima ou escreva um nome.'}>
          <input id={`${id}-name`} className="fin-input" value={account.name} maxLength={60} autoComplete="off" onChange={(e) => editAccount({ name: e.target.value })} {...field('name')} />
        </Field>
        <Field label="Quanto tem nela hoje?" htmlFor={`${id}-opening_balance_cents`} error={errors.opening_balance_cents} hint="Veja no app do banco. Daqui para frente, o saldo muda com o que você registrar.">
          <div className="sec-money">
            <span aria-hidden>{account.negative ? '- R$' : 'R$'}</span>
            <input id={`${id}-opening_balance_cents`} className="fin-input" inputMode="decimal" placeholder="0,00" autoComplete="off" value={account.balance}
              onChange={(e) => editAccount({ balance: moneyOnly(e.target.value) })} {...field('opening_balance_cents')} />
          </div>
        </Field>
        <label className="sec-check">
          <input type="checkbox" checked={account.negative} onChange={(e) => editAccount({ negative: e.target.checked })} />
          <span>A conta está no negativo</span>
        </label>
      </GateStep>
    )
  }
  if (step === 'income') {
    return (
      <GateStep key="renda" title="Quando entra seu dinheiro?" step={{ now: 3, total: TOTAL }} onBack={() => go('account')} onSubmit={finishIncome}
        lead='Com isso o app calcula o "Livre até o salário": quanto dá para gastar sem faltar para as contas.'
        actions={
          <>
            <button type="submit" className="btn-primary sec-wide">Continuar</button>
            <button type="button" className="btn-ghost sec-wide" onClick={() => { setWithIncome(false); go('protect') }}>Pular por enquanto</button>
          </>
        }>
        <Field label="Nome" htmlFor={`${id}-name`} error={errors.name}>
          <input id={`${id}-name`} className="fin-input" value={income.name} maxLength={60} autoComplete="off" onChange={(e) => editIncome({ name: e.target.value })} {...field('name')} />
        </Field>
        <div className="gate-two">
          <Field label="Quanto você recebe" htmlFor={`${id}-amount_cents`} error={errors.amount_cents}>
            <div className="sec-money">
              <span aria-hidden>R$</span>
              <input id={`${id}-amount_cents`} className="fin-input" inputMode="decimal" placeholder="0,00" autoComplete="off" value={income.amount}
                onChange={(e) => editIncome({ amount: moneyOnly(e.target.value) })} {...field('amount_cents')} />
            </div>
          </Field>
          <Field label="Dia do mês" htmlFor={`${id}-day`} error={errors.day}>
            <input id={`${id}-day`} className="fin-input" inputMode="numeric" placeholder="5" maxLength={2} autoComplete="off" value={income.day}
              onChange={(e) => editIncome({ day: e.target.value.replace(/\D/g, '') })} {...field('day')} />
          </Field>
        </div>
        {needsReceivedAnswer(income.day, todayLocal()) && (
          <fieldset>
            <legend className="field-label">O deste mês já caiu?</legend>
            <div className="gate-choice">
              <button type="button" className="gate-bank" aria-pressed={income.alreadyReceived} onClick={() => editIncome({ alreadyReceived: true })}>Já caiu</button>
              <button type="button" className="gate-bank" aria-pressed={!income.alreadyReceived} onClick={() => editIncome({ alreadyReceived: false })}>Ainda não</button>
            </div>
          </fieldset>
        )}
        <p className="field-hint">Vai cair em {account.name.trim()}. Se o valor muda, use o que você recebe em um mês fraco.</p>
      </GateStep>
    )
  }
  return <ProtectSteps step={{ now: 4, total: TOTAL }} onBack={() => go('income')} save={() => create(buildFirstData(name, account, withIncome ? income : null))} />
}
