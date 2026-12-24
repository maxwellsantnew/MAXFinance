# Publicar a versão web

O objetivo é colocar esta versão no ar **em um projeto novo da Vercel**, sem mexer no que já existe.
O resultado é só um conjunto de arquivos. Não há banco de dados nem variável de ambiente.

## Antes de começar

1. **Preencha [`src/lib/legal.ts`](../src/lib/legal.ts)** com nome e contato. O repositório é público: não coloque CPF nem seu e-mail pessoal, crie um só para o app. Eles aparecem na Política de Privacidade.
2. **Escolha o endereço com calma.** Os dados ficam presos ao endereço. Se ele mudar, o app abre vazio no endereço novo,
   e a pessoa precisa restaurar uma cópia de segurança.
3. **Ative a verificação em duas etapas** na Vercel e no GitHub. Quem controla essas contas controla o app publicado.
4. **Confira no computador:**

```bash
npm ci
npm test
npm run build
node scripts/check-out.mjs
npm run preview        # http://localhost:3000
```

O `check-out.mjs` precisa terminar sem erros.

## Criar o projeto novo

A branch `feat/offline-seguro` precisa estar no GitHub.

1. Na Vercel, clique em **Add New**, **Project**, e escolha o repositório `maxfinance`. O mesmo repositório pode ter vários projetos.
2. **Project Name:** use um nome diferente, por exemplo `maxfinance-offline`. Ele vira o endereço `.vercel.app`.
3. **Root Directory:** `financeapp`.
4. **Environment Variables:** deixe vazio. Não copie as variáveis do projeto antigo.
5. O resto vem do [`vercel.json`](../vercel.json): comando, pasta `out` e cabeçalhos de segurança. Clique em **Deploy**.

A primeira publicação usa a branch `main`, que ainda tem a versão antiga. Ela pode falhar. Isso não afeta o outro projeto. Agora aponte para a branch certa:

6. No projeto **novo**, abra **Settings**, **Environments**, **Production**, **Branch Tracking**.
7. Troque `main` por `feat/offline-seguro` e salve.
8. Em **Deployments**, clique em **Create Deployment** e informe `feat/offline-seguro`.

Os nomes dos menus seguem a [documentação da Vercel](https://vercel.com/docs/git) de dezembro de 2026.

## O que acontece com o projeto atual

- **Ele continua publicando a `main`.** Nada muda no endereço dele.
- **Um envio para `feat/offline-seguro` cria uma prévia nele também.** É normal e não troca a versão publicada.
- **Cuidado com o merge.** Se você juntar `feat/offline-seguro` na `main`, o projeto antigo publica esta versão no endereço
  antigo. As contas e os dados que estavam no servidor não aparecem nela. Só faça isso quando decidir aposentar a versão antiga.

## Conferir depois de publicar

- [ ] O endereço abre em uma janela anônima, sem pedir login da Vercel.
- [ ] No celular, instale o app, abra pelo ícone, ligue o modo avião e abra de novo.
- [ ] Nas ferramentas do navegador, em **Network**, só aparece o seu próprio endereço.
- [ ] Os cabeçalhos estão lá:

```bash
curl -sI https://SEU-ENDERECO.vercel.app | grep -i -E "content-security-policy|strict-transport|x-frame"
```

- [ ] Crie um cofre de teste, faça uma cópia, apague tudo e restaure.

Use o endereço principal, e não o das prévias. Cada prévia tem outro endereço e, por isso, outro cofre.

## Cuidados

- **Não ligue Analytics, Speed Insights nem a barra da Vercel.** O app promete não ter rastreador, e a política de segurança bloqueia parte deles.
- **Plano grátis (Hobby):** é para uso pessoal e não comercial. Se o app passar a dar dinheiro, reveja o plano.
- **Domínio próprio:** se quiser um, configure antes de cadastrar dados reais.

## Publicar uma atualização

1. Rode a conferência acima e envie para `feat/offline-seguro`.
2. A Vercel roda os testes e publica sozinha no projeto novo. Se um teste falhar, continua no ar a versão anterior.
3. Quem já usa o app recebe o aviso de versão nova ao abrir com internet. Os dados não mudam.

**Se algo der errado:** em **Deployments**, abra uma publicação anterior e escolha **Instant Rollback**. Se a versão com problema
mudou o formato dos dados, a versão antiga pode não conseguir ler. Nesse caso, publique uma correção em vez de voltar.
