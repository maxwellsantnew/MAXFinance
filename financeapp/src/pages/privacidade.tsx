import LegalLayout, { ControllerLine } from '@/components/legal/LegalLayout'

export default function PrivacidadePage() {
  return (
    <LegalLayout title="Política de Privacidade">
      <p>
        Esta política explica quais dados o MAXFinance guarda, por que guarda e como você controla esses dados,
        conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018, LGPD).
      </p>
      <ControllerLine />

      <h2>Quais dados guardamos</h2>
      <ul>
        <li><strong>Cadastro:</strong> e-mail, nome que você informar, data de criação da conta e o aceite destes termos.</li>
        <li><strong>Dados financeiros que você cadastra:</strong> contas, cartões, contas fixas, receitas e lançamentos.</li>
        <li><strong>Segurança:</strong> cookies de sessão e, se você ativar, o fator de verificação em duas etapas (2FA).</li>
        <li><strong>Uso do FinBot:</strong> só o horário de cada pergunta, para aplicar o limite de uso. O texto das conversas não é guardado.</li>
      </ul>

      <h2>Para que usamos</h2>
      <ul>
        <li>Mostrar seus saldos, gastos e relatórios (execução do serviço que você pediu).</li>
        <li>Manter sua conta segura e impedir abuso (legítimo interesse e segurança).</li>
        <li>Responder às perguntas que você faz ao FinBot.</li>
      </ul>
      <p>Não vendemos seus dados e não usamos seus dados para publicidade.</p>

      <h2>Com quem os dados são compartilhados</h2>
      <ul>
        <li><strong>Supabase:</strong> banco de dados e login, onde sua conta fica guardada.</li>
        <li><strong>Vercel:</strong> hospedagem do site.</li>
        <li><strong>Anthropic (Claude):</strong> quando você usa o FinBot, sua pergunta e um resumo dos seus números do mês são enviados para gerar a resposta.</li>
        <li><strong>Google:</strong> só se você escolher entrar com Google.</li>
      </ul>
      <p>Esses serviços podem processar dados fora do Brasil, com as garantias previstas na LGPD.</p>

      <h2>Cookies e armazenamento no aparelho</h2>
      <p>
        Usamos apenas cookies necessários para manter você conectado. No navegador, seus dados financeiros não ficam
        salvos no aparelho. No app de celular, as telas que você já abriu ficam guardadas no armazenamento privado do
        app por até 7 dias, para funcionar sem internet, e são apagadas quando você sai da conta.
      </p>

      <h2>Por quanto tempo</h2>
      <p>Enquanto sua conta existir. Ao excluir a conta, todos os seus dados são apagados do banco na mesma hora.</p>

      <h2>Seus direitos</h2>
      <ul>
        <li><strong>Ver e baixar seus dados:</strong> em Configurações, “Baixar meus dados”.</li>
        <li><strong>Corrigir:</strong> edite qualquer informação direto no app.</li>
        <li><strong>Excluir:</strong> em Configurações, “Excluir minha conta”.</li>
        <li><strong>Tirar dúvidas ou reclamar:</strong> pelo contato acima ou na Autoridade Nacional de Proteção de Dados (ANPD).</li>
      </ul>

      <h2>Segurança</h2>
      <p>
        A conexão é sempre criptografada (HTTPS), a sessão fica em cookie que o JavaScript da página não lê, e o banco
        só deixa cada pessoa ver as próprias informações. Nenhum sistema é 100% seguro: se acontecer um incidente que
        afete você, avisaremos.
      </p>

      <h2>Mudanças nesta política</h2>
      <p>Quando esta política mudar, o app vai pedir que você leia e aceite a nova versão.</p>
    </LegalLayout>
  )
}
