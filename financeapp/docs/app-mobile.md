# MAXFinance no celular

Há três caminhos. Todos usam o mesmo código, e em todos os dados ficam só no aparelho.

| Caminho | Custo | Precisa de Mac? | Bom para |
|---|---|---|---|
| **Tela de Início** (iPhone ou Android) | Grátis | Não | Começar a usar hoje |
| **APK** (Android) | Grátis | Não | Ter o app Android sem loja |
| **TestFlight e App Store** (iPhone) | Conta paga da Apple, US$ 99 por ano | Não: o GitHub usa um Mac por você | Ter o app nativo no iPhone |

> **Cada caminho tem um cofre próprio.** Os dados do site não aparecem no app instalado, nem o contrário.
> Para mudar de um para outro, faça uma cópia de segurança (`.maxbackup`) e restaure do outro lado.

**O que já foi conferido:** o projeto passa na sincronização do Capacitor, as permissões finais foram simuladas com a
ferramenta do Android e os ícones foram vistos em vários tamanhos. **O que falta:** compilar os dois apps e testar em um
Android e em um iPhone de verdade. Antes de colocar seus dados reais, siga a [lista de testes](#lista-de-testes-no-aparelho).

## iPhone pela Tela de Início

1. Abra o endereço do MAXFinance no **Safari**.
2. Toque em **Compartilhar** e depois em **Adicionar à Tela de Início**.
3. Deixe **Abrir como App** ligado e toque em **Adicionar**.
4. Feche o Safari e abra pelo ícone. Só então comece a cadastrar.

Comece pelo ícone porque o iPhone guarda os dados do ícone separados dos dados do Safari. Apagar o ícone apaga os dados.

Nesse caminho não há lembretes com o app fechado. O iPhone só permite isso com um servidor ou com o app nativo.

## Android

### APK pelo GitHub

O arquivo [`app-mobile.yml`](../../.github/workflows/app-mobile.yml) monta o app a cada envio de código.
Para baixar: GitHub, aba **Actions**, **App mobile**, escolha a execução e veja **Artifacts**.

| Arquivo | Quando sai | Use para |
|---|---|---|
| `maxfinance-android-debug` | Ainda não há chave nos segredos | Só testar, com dados inventados |
| `maxfinance-android-release` | A chave está nos segredos | Usar de verdade |

**Não guarde dados reais na versão de teste.** A assinatura dela muda a cada execução. A próxima não instala por cima:
você teria de desinstalar o app, e isso apaga o cofre.

### Criar a chave de assinatura (uma vez só)

A chave prova que uma atualização veio de você. Você precisa do Java (JDK) no computador.

```bash
mkdir -p ~/.maxfinance && cd ~/.maxfinance
keytool -genkeypair -v -keystore maxfinance.keystore -alias maxfinance \
  -keyalg RSA -keysize 4096 -validity 10000 -storetype PKCS12
```

Escolha uma senha forte. Nesse formato, a senha do arquivo e a da chave são a mesma.

**Guarde o arquivo e a senha em dois lugares seguros**, por exemplo um gerenciador de senhas e um pendrive.

- **Se perder a chave,** você não consegue mais atualizar o app. Cada pessoa teria de fazer uma cópia, desinstalar e instalar outro.
- **Se alguém pegar a chave,** essa pessoa consegue criar uma atualização falsa que o Android aceita como sua.
- **Nunca coloque a chave no repositório.** O `.gitignore` bloqueia `*.keystore`, `*.jks` e `keystore.properties`, mas a atenção é sua.

### Colocar a chave no GitHub

Transforme o arquivo em texto:

```bash
base64 -w0 maxfinance.keystore            # Linux
base64 -i maxfinance.keystore | pbcopy    # macOS (já copia)
```

```powershell
# Windows (já copia)
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\.maxfinance\maxfinance.keystore")) | Set-Clipboard
```

No GitHub, vá em **Settings**, **Secrets and variables**, **Actions** e crie:

| Segredo | Valor |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | O texto gerado acima |
| `ANDROID_KEYSTORE_PASSWORD` | A senha |
| `ANDROID_KEY_ALIAS` | `maxfinance` |
| `ANDROID_KEY_PASSWORD` | A mesma senha |

Na próxima execução, o APK sai assinado. A chave não é usada em pull requests.

### Montar no próprio computador

Precisa do Android Studio e do JDK 21. Crie `~/.maxfinance/keystore.properties`:

```properties
storeFile=/caminho/completo/maxfinance.keystore
storePassword=SUA_SENHA
keyAlias=maxfinance
keyPassword=SUA_SENHA
```

```bash
npm ci
npm run mobile:sync
cd android && ./gradlew assembleRelease
# app/build/outputs/apk/release/app-release.apk
```

### Instalar e atualizar

1. Passe o APK para o celular e abra. O Android pede para permitir instalação por aquele app.
2. Para atualizar, instale o APK novo **por cima**. Não desinstale: isso apaga o cofre.
3. Antes de cada atualização, faça uma cópia de segurança.

A cada versão, aumente `versionCode` em [`android/app/build.gradle`](../android/app/build.gradle). O Android recusa um número menor.

### Regra do Google para apps fora da loja

O Google está exigindo que quem publica apps Android se identifique. A regra começou no Brasil em 30 de setembro de 2026
para as lojas participantes. As [perguntas frequentes do Google](https://developer.android.com/developer-verification/guides/faq?hl=en)
dizem que ela ainda não vale para quem instala o APK direto, e que a expansão mundial começa em 2027.
Quando valer, estas são as opções para um app sem registro:

- **Conta de distribuição limitada:** grátis, sem documento, para estudantes e uso pessoal. A
  [ajuda do Google](https://support.google.com/android-developer-console/answer/16561738?hl=en) fala em até 50 aparelhos.
- **Liberação no próprio celular:** a pessoa ativa uma opção avançada, reinicia, espera um dia e confirma.
- **Cabo USB:** instalar pelo computador com `adb install` continua permitido.

Consultado em dezembro de 2026. O Google já mudou detalhes dessa regra, então confira antes de distribuir.

### Google Play (opcional)

O APK assinado vem junto com um arquivo `.aab`, que é o formato da loja. A conta de desenvolvedor custa US$ 25, uma vez.
Contas pessoais novas também precisam fazer um teste fechado com outras pessoas antes de publicar. Confira as regras atuais no Play Console.

## iPhone pelo TestFlight, sem Mac

O TestFlight é o app da Apple para instalar versões antes da loja. O GitHub compila em um Mac dele e envia.
**Este caminho está pronto no código, mas nunca foi executado:** ele depende da conta paga.

### Preparar (uma vez só)

1. Entre no [Apple Developer Program](https://developer.apple.com/programs/) e anote o **Team ID**.
2. Em **Certificates, Identifiers & Profiles**, registre o identificador `com.maxwellsantnew.maxfinance`.
3. No **App Store Connect**, crie o app com esse identificador.
4. Em **Users and Access**, **Integrations**, crie uma chave da API com o papel **Admin**. Baixe o arquivo `.p8`: ele só aparece uma vez.
5. No GitHub, em **Settings**, **Environments**, crie o ambiente `testflight`. Se o seu plano permitir, exija a sua aprovação.
6. Dentro do ambiente, crie os segredos:

| Segredo | Valor |
|---|---|
| `APPSTORE_API_KEY_BASE64` | O arquivo `.p8` em base64 (mesmo comando da chave do Android) |
| `APPSTORE_API_KEY_ID` | O código da chave |
| `APPSTORE_API_ISSUER_ID` | O código do emissor, na mesma página |
| `APPLE_TEAM_ID` | O Team ID |

### Enviar

1. No GitHub, abra **Actions**, **App mobile**, **Run workflow**.
2. Escolha a branch, marque a opção do TestFlight e confirme.
3. Quando a Apple terminar de processar, convide você mesmo como testador interno no App Store Connect.
4. No iPhone, instale o app **TestFlight** e aceite o convite.

- Cada versão do TestFlight vale por 90 dias. Envie outra antes de vencer e faça cópias de segurança.
- Se o erro falar em "no devices", registre o seu iPhone em **Devices** no site da Apple e tente de novo.
- Minutos de Mac no GitHub custam mais que os de Linux em repositório privado.

### App Store

A versão enviada ao TestFlight pode ir para a App Store. Falta preencher a ficha do app, com capturas de tela, descrição,
endereço da Política de Privacidade e as respostas de privacidade. A resposta de coleta de dados é **"não coletamos dados"**,
e só continua verdadeira enquanto o app não ganhar servidor, analytics ou anúncios. A Apple revisa e pode recusar.

### Declaração de criptografia

A Apple pergunta se o app usa criptografia, por causa das leis de exportação dos Estados Unidos.
O projeto responde com `ITSAppUsesNonExemptEncryption = false` no [`Info.plist`](../ios/App/App/Info.plist).

- **O que essa resposta diz:** o app usa criptografia, mas só de tipos que não exigem enviar documentos para a Apple.
- **Por que escolhemos:** o MAXFinance usa AES-GCM, HKDF e HMAC do próprio sistema e o Argon2id, um padrão público
  (RFC 9106), para transformar PIN e senha em chave. Nada foi inventado.
- **O ponto de atenção:** o Argon2id vai dentro do app, porque o sistema não oferece. Pela
  [tabela da Apple](https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption/),
  um algoritmo padrão que não vem do sistema pede uma declaração francesa, e só para quem distribui **na França**.

**O que você precisa confirmar antes de publicar:**

1. Deixe a França fora da lista de países, ou envie a declaração francesa.
2. Veja se o seu caso pede o relatório anual de autoclassificação do governo dos Estados Unidos.
3. Se mudar a criptografia do app, responda de novo.

Isto explica a escolha do projeto. Não é orientação jurídica.

## Como os projetos nativos foram configurados

- **As telas vão dentro do app.** O app não abre um site. Uma mudança só chega ao celular com uma versão nova.
- **Android sem internet.** O [`AndroidManifest.xml`](../android/app/src/main/AndroidManifest.xml) remove a permissão
  `INTERNET`, mesmo que uma biblioteca tente incluir. A montagem falha se ela aparecer no APK. Por isso, o modo
  `cap run --live-reload` não funciona.
- **Permissões do Android:** biometria, notificações e reagendar os lembretes quando o celular reinicia.
- **Fora da cópia do Google.** O cofre depende de uma chave que não sai do aparelho. Uma cópia automática restauraria um cofre que não abre.
- **Sem registros.** O app não escreve dados no log do sistema.
- **Sem encolher o código Android (R8).** O ganho seria pequeno, e um erro só apareceria com o app em uso.
- **Ícones e abertura.** `npm run icons` desenha tudo a partir de um único desenho. Se o navegador do Playwright não estiver
  instalado, indique um com `CHROMIUM_PATH`.
- **Depois de mudar o app:** `npm run mobile:sync` gera a versão final e copia para os dois projetos.

## Lista de testes no aparelho

Faça com dados inventados, nos dois sistemas:

- [ ] O app abre em modo avião.
- [ ] Criar PIN, bloquear, errar cinco vezes e ver a espera.
- [ ] Ativar a biometria, abrir com ela, cadastrar outro dedo ou rosto e ver o app pedir o PIN.
- [ ] Usar o código de recuperação e receber um código novo.
- [ ] Salvar uma cópia em Arquivos ou no Drive, conferir no app, apagar tudo e restaurar.
- [ ] Importar um extrato OFX ou CSV.
- [ ] Ligar os lembretes, fechar o app e receber o aviso. Reiniciar o celular e receber outro.
- [ ] Ver a lista de apps abertos: os valores não podem aparecer.
- [ ] Ler o relógio e a bateria no topo da tela, com o app no claro e no escuro.
- [ ] Instalar uma versão nova por cima e ver os dados no lugar.
