import Link from 'next/link'
import LegalLayout, { ControllerLine } from '@/components/legal/LegalLayout'

export default function PrivacidadeAppPage() {
  return (
    <LegalLayout title="Política de Privacidade do app MAXFinance (Google Play)">
      <p>
        <strong>Esta política vale para o app MAXFinance baixado na Google Play.</strong> O app não tem cadastro, não tem
        servidor e não recebe seus dados. Tudo o que você registra fica no seu aparelho, criptografado. A versão com
        conta do site tem a sua própria <Link href="/privacidade" className="underline">política de privacidade</Link>.
      </p>
      <ControllerLine />

      <h2>O que fica guardado, e onde</h2>
      <p>
        Contas, cartões, lançamentos, dívidas, metas, preferências e o nome que você quiser usar ficam em um arquivo criptografado dentro do
        próprio aparelho. Ninguém que faz o app consegue ver, copiar ou recuperar esse conteúdo.
      </p>
      <p>
        Crie um PIN em Configurações. Sem ele, qualquer pessoa que pegar o aparelho desbloqueado consegue abrir o app.
      </p>
      <p>
        O tema e as cores escolhidos ficam também fora desse arquivo, para a tela já abrir certa. Eles não dizem nada sobre o seu dinheiro.
      </p>

      <h2>O que o app não faz</h2>
      <ul>
        <li>Não pede e-mail, telefone, CPF nem senha do banco.</li>
        <li>Não se conecta ao seu banco. O extrato que você importa é lido no aparelho.</li>
        <li>Não usa cookies de rastreamento, anúncios nem ferramentas que medem o que você faz.</li>
        <li>Não vende nem compartilha dados. Não há o que vender: eles não chegam até nós.</li>
      </ul>

      <h2>O que a internet vê</h2>
      <p>
        Na versão instalada pelo navegador, os arquivos do app são baixados da Vercel, a empresa que hospeda o site. Como em qualquer site, ela
        recebe na hora do download o endereço IP, a data, a hora e o tipo de navegador, e pode guardar esses registros por um tempo para manter o
        serviço no ar e seguro. A Vercel pode fazer isso fora do Brasil. Esses registros não têm nada do que você digita no app.
      </p>
      <p>
        O mesmo acontece quando o app procura uma versão nova. Depois de instalado, ele funciona sem internet. Se você baixar o app por uma loja,
        valem também as regras de privacidade da loja.
      </p>

      <h2>Quando um dado sai do aparelho</h2>
      <p>Só quando você manda:</p>
      <ul>
        <li><strong>Cópia de segurança:</strong> o arquivo sai protegido pela senha que você criar. Você escolhe onde guardar.</li>
        <li><strong>Planilha CSV:</strong> sai sem proteção. Quem abrir o arquivo vê os lançamentos.</li>
        <li><strong>Lugar escolhido por você:</strong> se guardar o arquivo no iCloud, no Google Drive ou no e-mail, valem as regras desses serviços.</li>
      </ul>

      <h2>Lembretes e biometria</h2>
      <p>
        No app de celular, os lembretes são agendados no próprio aparelho e não mostram valores nem nomes de contas. O desbloqueio por rosto ou
        digital é feito pelo sistema: o app só recebe a resposta “é você” ou “não é”.
      </p>

      <h2>Se você perder o acesso</h2>
      <p>
        Se você perder o aparelho, ou esquecer o PIN e o código de recuperação, e não tiver uma cópia de segurança, os dados não voltam. Não existe
        uma porta dos fundos. Essa é a consequência de só você ter a chave.
      </p>

      <h2>Seus direitos pela LGPD</h2>
      <p>A Lei Geral de Proteção de Dados (Lei nº 13.709/2018) garante que você controle seus dados. Aqui, você faz isso direto no app:</p>
      <ul>
        <li><strong>Ver e corrigir:</strong> toque em qualquer lançamento, conta ou cartão.</li>
        <li><strong>Levar com você:</strong> em Configurações, use “Cópia de segurança” ou “Exportar planilha”.</li>
        <li><strong>Apagar:</strong> em Configurações, use “Apagar tudo”. Apagar o app do aparelho também apaga os dados.</li>
        <li><strong>Reclamar:</strong> você pode procurar a Autoridade Nacional de Proteção de Dados (ANPD).</li>
      </ul>

      <h2>Crianças e adolescentes</h2>
      <p>O app não pergunta a idade e não coleta dados de ninguém. Menores de 18 anos devem usar com a orientação de um responsável.</p>

      <h2>Se esta política mudar</h2>
      <p>O texto novo vem junto com uma atualização do app, com a data no topo.</p>
    </LegalLayout>
  )
}
