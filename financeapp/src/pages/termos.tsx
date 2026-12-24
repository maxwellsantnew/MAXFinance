import Link from 'next/link'
import LegalLayout, { ControllerLine } from '@/components/legal/LegalLayout'

export default function TermosPage() {
  return (
    <LegalLayout
      title="Termos de Uso"
      summary="O MAXFinance ajuda você a organizar seu dinheiro. Ele não movimenta dinheiro, não substitui o seu banco e não dá conselho financeiro."
    >
      <p>Ao usar o app, você concorda com estes termos.</p>
      <ControllerLine />

      <h2>O que o app faz</h2>
      <p>
        Você registra contas, cartões, gastos, dívidas e metas, e o app faz as contas. Ele não paga boletos, não faz transferências e não se conecta
        ao seu banco. Marcar uma conta como paga aqui só registra: o pagamento é feito por você, no banco.
      </p>

      <h2>As contas são estimativas</h2>
      <p>
        “Livre até o salário”, “Posso comprar?”, os planos para quitar dívidas e as datas previstas são calculados com o que você digitou. Se faltar
        uma conta ou um valor estiver errado, o resultado também estará. Os juros do seu contrato podem ser cobrados de outro jeito. Confira com o
        extrato e com o banco antes de decidir.
      </p>
      <p>O app não oferece consultoria de investimentos, de crédito nem de impostos. Para decisões importantes, procure um profissional.</p>

      <h2>O que fica por sua conta</h2>
      <ul>
        <li>Guardar o PIN e o código de recuperação. Não temos como descobrir nem trocar por você.</li>
        <li>Criar cópias de segurança e guardar em outro lugar.</li>
        <li>Cuidar dos arquivos que você tirar do app, como a planilha.</li>
        <li>Manter o celular com bloqueio de tela e com o sistema atualizado.</li>
      </ul>
      <p>
        <strong>Sem cópia, não há recuperação.</strong> Se o aparelho for perdido, quebrar ou for apagado, ou se você esquecer o PIN e o código, os
        dados não voltam. Apagar o app da Tela de Início ou limpar os dados do navegador também apaga tudo.
      </p>

      <h2>Uso do app</h2>
      <p>O app é para uso pessoal. Você pode usar de graça e parar quando quiser. O nome, a marca e o desenho do MAXFinance não podem ser usados como se fossem seus.</p>

      <h2>Garantias</h2>
      <p>
        Trabalhamos para o app funcionar bem, mas ele é oferecido como está e pode ter erros. Nada aqui tira os direitos que a lei garante a você,
        como os do Código de Defesa do Consumidor.
      </p>

      <h2>Privacidade</h2>
      <p>Seus dados ficam só com você. Os detalhes estão na <Link href="/privacidade" className="underline">Política de Privacidade</Link>.</p>

      <h2>Mudanças e lei</h2>
      <p>Se estes termos mudarem, o texto novo vem em uma atualização do app, com a data no topo. Valem as leis do Brasil.</p>
    </LegalLayout>
  )
}
