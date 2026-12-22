import Link from 'next/link'
import { CalendarCheck, Landmark, Wallet } from 'lucide-react'

const STEPS = [
  { icon: Landmark, title: 'Cadastre uma conta', text: 'Seu banco ou sua carteira, com o saldo de hoje.' },
  { icon: Wallet, title: 'Diga quando você recebe', text: 'Salário, bolsa ou o que entra todo mês.' },
  { icon: CalendarCheck, title: 'Anote as contas fixas', text: 'Aluguel, internet, mensalidade.' },
]

/** Primeira vez no app: o que fazer e o que a pessoa ganha com isso. */
export default function FirstSteps() {
  return (
    <section className="glass rounded-2xl first-steps" aria-labelledby="comeco-titulo">
      <h2 id="comeco-titulo">Três passos e o app já responde quanto está livre</h2>
      <ol>
        {STEPS.map(({ icon: Icon, title, text }, i) => (
          <li key={title}>
            <span className={i === 0 ? 'step-icon step-icon-now' : 'step-icon'} aria-hidden><Icon size={20} /></span>
            <span><strong>{title}</strong><span className="block">{text}</span></span>
          </li>
        ))}
      </ol>
      <Link href="/bancos" className="btn-primary btn-link w-full">Cadastrar minha primeira conta</Link>
    </section>
  )
}
