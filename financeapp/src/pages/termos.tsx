import Link from 'next/link'
import LegalLayout, { ControllerLine } from '@/components/legal/LegalLayout'

export default function TermosPage() {
  return (
    <LegalLayout title="Termos de Uso">
      <p>Ao criar uma conta no MAXFinance, você concorda com estes termos.</p>
      <ControllerLine />

      <h2>O que é o MAXFinance</h2>
      <p>
        Um app gratuito para organizar suas finanças pessoais: contas, cartões, contas fixas, receitas e gastos, com
        relatórios e um assistente com inteligência artificial (FinBot). O MAXFinance não movimenta dinheiro e não se
        conecta ao seu banco.
      </p>

      <h2>Sua conta</h2>
      <ul>
        <li>Você precisa ter 18 anos ou mais, ou autorização de um responsável.</li>
        <li>Guarde sua senha com cuidado. Recomendamos ativar a verificação em duas etapas.</li>
        <li>Os dados que você cadastra são seus. Você pode baixar ou apagar tudo em Configurações.</li>
      </ul>

      <h2>FinBot</h2>
      <p>
        As respostas do FinBot são geradas por inteligência artificial e podem ter erros. Elas são dicas gerais e não
        substituem a orientação de um profissional de finanças. Existe um limite de perguntas por hora.
      </p>

      <h2>Uso permitido</h2>
      <p>Não use o app para atividades ilegais, nem tente acessar dados de outras pessoas ou sobrecarregar o serviço.</p>

      <h2>Disponibilidade</h2>
      <p>
        O serviço é oferecido como está, sem garantia de funcionar sem interrupções. Os valores mostrados dependem do
        que você cadastra; confira sempre com o extrato do seu banco.
      </p>

      <h2>Encerramento</h2>
      <p>Você pode excluir sua conta quando quiser. Contas usadas de forma abusiva podem ser suspensas.</p>

      <h2>Privacidade</h2>
      <p>
        Como tratamos seus dados está na <Link href="/privacidade" className="underline">Política de Privacidade</Link>.
      </p>

      <h2>Mudanças e lei aplicável</h2>
      <p>
        Quando estes termos mudarem, o app vai pedir um novo aceite. Valem as leis do Brasil, incluindo o Código de
        Defesa do Consumidor e a LGPD.
      </p>
    </LegalLayout>
  )
}
