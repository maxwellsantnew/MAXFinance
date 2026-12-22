# MAXFinance

**Seu dinheiro, só com você.**

O MAXFinance é um app de finanças pessoais que funciona inteiro no aparelho. Não tem
cadastro, não tem servidor e não pede a senha do banco. Os dados ficam no celular ou no
computador da pessoa, criptografados, e só saem de lá se ela mesma exportar.

Funciona no navegador, instalado na Tela de Início, e tem projetos para Android e iPhone.

<!-- Capturas de tela: Início, Posso comprar? e Segurança. -->

## O que ele faz

| Tela | Para que serve |
|---|---|
| **Início** | Mostra quanto está **livre até o próximo salário**, já descontando as contas que vencem até lá |
| **Gastos** | Lançamentos, compras parceladas e importação do extrato do banco (OFX ou CSV) |
| **Contas** | Contas fixas e rendas do mês, com o que está pago, pendente ou atrasado |
| **Bancos** | Saldos, cartões e faturas |
| **Planos** | "Posso comprar?", linha da liberdade, dívidas, metas, limites e parceladas |
| **Planilha** | Entradas e gastos em seis meses, gastos por categoria, por dia e por forma de pagamento |

Duas ideias guiam as telas:

- **Responder antes de mostrar gráfico.** A pergunta mais comum é "posso gastar isso?".
  O app responde "cabe", "apertado" ou "não cabe" e explica a conta que fez.
- **Mostrar a saída.** A linha da liberdade diz em que mês cada parcela e cada dívida
  termina, e quanto volta a sobrar.

Também tem modo simples, oito paletas de cor em claro e escuro, e um botão para esconder os valores.

## Por que é diferente

Muitos apps de finanças pedem um cadastro e guardam os dados em um servidor. Aqui não existe
esse servidor. Isso muda três coisas:

1. **Não há banco de dados central para vazar.** Cada pessoa tem o próprio cofre, no próprio aparelho.
2. **Funciona sem internet.** Depois de instalado, o app abre em modo avião.
3. **A responsabilidade também muda.** Se a pessoa perder o aparelho sem ter uma cópia de
   segurança, ninguém recupera os dados. O app avisa disso e ajuda a fazer a cópia.

## Como a segurança funciona

```mermaid
flowchart LR
  P["PIN + chave do aparelho"] --> K
  B["Biometria, se ativada"] --> K
  R["Código de recuperação"] --> K
  K["Chave dos dados,<br/>sorteada pelo app"] -->|abre| C[("Cofre no aparelho<br/>AES-256-GCM")]
  C -->|com outra senha| M[("Cópia de segurança<br/>.maxbackup")]
```

- **O PIN não é só uma tela na frente.** Ele faz parte da chave. Quando há PIN, os dados só abrem com
  ele, com a biometria ou com o código de recuperação.
- **Testar PINs é lento de propósito.** O Argon2id gasta 64 MB de memória em cada tentativa, e
  o app aumenta a espera depois de alguns erros.
- **O app não manda dados para fora.** A política de segurança da página (CSP) bloqueia conexões
  com outros endereços. No Android, o app nem pede a permissão de internet.
- **Cada gravação é conferida.** O app grava, lê de volta e compara. As gravações anteriores
  ficam como reserva.

Nenhum app protege de tudo. O que ele protege, o que não protege e o formato exato do arquivo
estão em [`financeapp/docs/seguranca.md`](financeapp/docs/seguranca.md).

## Como rodar

Precisa do Node.js 22 ou mais novo. Não há variável de ambiente para preencher.

```bash
cd financeapp
npm ci
npm run dev        # http://localhost:3000
```

| Comando | O que faz |
|---|---|
| `npm test` | Roda os testes automáticos |
| `npm run typecheck` | Confere os tipos do TypeScript |
| `npm run lint` | Confere o estilo do código |
| `npm run build` | Gera a versão final na pasta `out/` |
| `npm run preview` | Abre a pasta `out/` com os mesmos cabeçalhos de segurança da publicação |
| `node scripts/check-out.mjs` | Procura na versão final endereços externos e outros problemas de segurança |
| `npm run icons` | Desenha de novo os ícones da web, do Android e do iPhone |
| `npm run mobile:sync` | Copia a versão final para os projetos Android e iPhone |

O modo sem internet só liga na versão final. Para testar, use `npm run build` e `npm run preview`.

## Estrutura das pastas

```text
.github/workflows/     Conferência automática e montagem dos apps
financeapp/
  src/pages/           Endereços do app (uma página por tela)
  src/components/      Telas e peças da interface
  src/lib/engine/      Regras do dinheiro: saldos, faturas, parcelas, dívidas, projeções
  src/lib/vault/       O cofre: criptografia, PIN, biometria, gravação e cópia
  src/lib/__tests__/   Testes automáticos
  scripts/             Ícones, paletas, modo sem internet e conferência da versão final
  android/  ios/       Projetos nativos (Capacitor)
  docs/                Segurança, app de celular e publicação
```

## Decisões técnicas

| Decisão | Motivo |
|---|---|
| **Sem servidor** | A primeira versão tinha login, banco de dados na nuvem e assistente de IA. Para dados tão pessoais, o melhor servidor é nenhum: menos custo, menos risco e nada para vazar |
| **Next.js com exportação estática** | O resultado é só HTML, CSS e JavaScript. Serve para a web e para os apps, sem código rodando fora do aparelho |
| **Dinheiro em centavos inteiros** | Números com vírgula acumulam erro de arredondamento. `R$ 0,10 + R$ 0,20` precisa dar `R$ 0,30` |
| **Regras separadas das telas** | As contas de dinheiro e o cofre não dependem da interface. Dá para testar sem abrir o navegador |
| **WebCrypto e Argon2id** | Criptografia conhecida e revisada, sem algoritmo inventado. Se o aparelho não tiver o recurso, o app para e avisa, em vez de usar algo mais fraco |
| **Um arquivo só, gravado por inteiro** | Ou a mudança entra completa, ou fica a versão anterior. Não existe dado salvo pela metade |
| **Capacitor** | Um código só para web, Android e iPhone, com acesso ao Keystore e ao Keychain, onde o sistema guarda chaves |

Tecnologias: TypeScript, React 18, Next.js 15, Tailwind CSS, Zod, Recharts, Vitest e Capacitor 8.

## Situação atual

- As regras de dinheiro e o cofre têm testes automáticos.
- Os projetos Android e iPhone estão configurados, mas **ainda não foram testados em um aparelho de verdade**.
- O app não passou por uma auditoria de segurança externa.

## Mais detalhes

- [Segurança: o que protege e o que não protege](financeapp/docs/seguranca.md)
- [App para Android e iPhone](financeapp/docs/app-mobile.md)
- [Como publicar a versão web](financeapp/docs/publicar.md)
