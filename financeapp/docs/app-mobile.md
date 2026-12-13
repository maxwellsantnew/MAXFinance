# App de celular (Android e iOS)

O MAXFinance vira app de celular com o [Capacitor](https://capacitorjs.com/).
O app nativo abre a versão publicada do MAXFinance numa WebView (o "navegador"
interno do app). Web e celular usam o mesmo código, o mesmo login e os mesmos
dados no Supabase.

## Por que assim (e não React Native)

- O app depende do servidor: as rotas `/api`, o login com cookie `httpOnly`
  e o RLS do Supabase rodam no Next.js. Empacotar só os arquivos estáticos
  obrigaria a reescrever toda a parte de dados e de login.
- Reescrever as telas em React Native/Expo seria refazer o app inteiro e manter
  dois códigos.
- O layout já é responsivo e já trata as bordas do celular
  (`env(safe-area-inset-*)`), então dentro do app ele fica igual a um app nativo.
- Toda correção publicada na Vercel chega no app na hora, sem nova versão na loja.

Nos computadores (Windows, Linux e macOS) o caminho continua sendo o PWA:
abrir o site no Chrome ou no Edge e clicar em **Instalar app**.

## O que tem no projeto

| Arquivo ou pasta | Para que serve |
|---|---|
| `capacitor.config.ts` | Configuração do app: nome, id (`com.maxwellsantnew.maxfinance`), endereço que ele abre, cores, tela de abertura |
| `mobile/server.json` | Endereço do MAXFinance que o app abre |
| `mobile/www/erro.html` | Tela "Sem conexão", mostrada quando não há internet |
| `android/` | Projeto Android (abre no Android Studio) |
| `ios/` | Projeto iOS (abre no Xcode, só no Mac) |
| `resources/` | Imagens de origem do ícone e da tela de abertura |
| `src/lib/native.ts` | Botão "voltar" do Android, tela de abertura e atualização dos dados ao reabrir o app |
| `.github/workflows/app-mobile.yml` | Gera o APK de teste a cada push |

## Antes de tudo: o endereço do app

O app abre o endereço de `mobile/server.json`
(hoje `https://max-finance-ten.vercel.app`). Esse endereço precisa estar
rodando **esta versão** do MAXFinance (com Supabase). Enquanto a Vercel publica
a `main` antiga, você tem duas opções:

1. Mesclar esta branch e a `feat/contas-persistencia-lgpd` na `main` e
   configurar as variáveis do Supabase na Vercel; ou
2. Apontar o app para outro deploy ou para o seu PC (veja "Testar com o seu PC").

> Deploys de preview da Vercel costumam ter **Vercel Authentication** ligado.
> O app não consegue passar por essa tela. Use o domínio de produção ou
> desligue a proteção daquele deploy.

## Jeito mais fácil: baixar o APK pelo GitHub (Android)

1. Faça push desta branch. A action **App mobile** roda sozinha.
2. No GitHub, abra **Actions → App mobile → (a execução mais recente)**.
3. Em **Artifacts**, baixe `maxfinance-android-debug` e descompacte.
4. Mande o `app-debug.apk` para o celular (Drive, cabo ou WhatsApp para você mesmo).
5. No celular, abra o arquivo e permita "instalar apps desconhecidos" quando o
   Android pedir.

Para a action usar outro endereço, crie em
**Settings → Secrets and variables → Actions → Variables** uma variável
`CAP_SERVER_URL`.

## Rodar no Android pelo Android Studio

Precisa de: Node.js 22+, [Android Studio](https://developer.android.com/studio) e JDK 21
(o Android Studio já traz).

```bash
cd financeapp
npm install
npm run mobile:android   # sincroniza e abre o projeto no Android Studio
```

No Android Studio, ligue o celular com **Depuração USB** ativada (ou use um
emulador) e clique em **Run ▶**. Pelo terminal também dá:
`npm run mobile:run:android`.

## Rodar no iPhone (precisa de um Mac)

```bash
cd financeapp
npm install
npm run mobile:ios       # sincroniza e abre no Xcode
```

No Xcode, escolha seu Apple ID em **Signing & Capabilities** e clique em **Run ▶**
com o iPhone conectado.

## Testar com o seu PC (desenvolvimento)

Com o `npm run dev` rodando, descubra o IP do PC na rede (ex.: `192.168.0.10`) e:

```bash
CAP_SERVER_URL=http://192.168.0.10:3000 npm run mobile:run:android
```

O celular precisa estar no mesmo Wi-Fi. HTTP sem criptografia só é liberado
nesse modo. Lembre de colocar o mesmo endereço em `NEXT_PUBLIC_APP_URL` no
`.env.local`. Para voltar ao normal, rode `npm run mobile:sync` sem a variável.

## Trocar ícone e tela de abertura

Edite as imagens em `resources/` (`icon-only.png`, `icon-foreground.png`,
`icon-background.png`, `splash.png`, `splash-dark.png`) e rode:

```bash
npm run mobile:assets
```

## Diferenças dentro do app

- **Login com Google fica escondido.** O Google bloqueia login dentro de
  WebView. Use e-mail e senha (com 2FA, se ativado).
- **Links dos e-mails** (confirmar cadastro, recuperar senha) abrem no navegador
  do celular. Depois de confirmar, volte ao app e entre normalmente.
- **Botão voltar do Android** fecha modais, volta de tela e, na tela inicial, fecha o app.
- **Ao reabrir o app**, os dados do mês são recarregados.
- **Backup automático do Android está desligado** (`allowBackup="false"`), para a
  sessão não ser copiada para a nuvem do Google (LGPD).

## Para publicar nas lojas (falta)

- Criar as páginas `/termos` e `/privacidade` (as lojas exigem um link para a
  política de privacidade; hoje esses links dão 404).
- Gerar uma chave de assinatura e um build de release (`.aab`) no Android Studio.
- Conta de desenvolvedor: Google Play (taxa única) e Apple Developer (anual).
- A Apple pode recusar apps que são "só um site". Para a App Store, vale somar
  recursos nativos (notificações de contas a vencer, biometria para abrir o app).
