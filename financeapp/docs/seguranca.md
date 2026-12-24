# Segurança do MAXFinance

Este documento diz o que o app protege, o que ele não protege e como o cofre funciona por dentro.
O código está em [`src/lib/vault/`](../src/lib/vault/). Se o texto e o código discordarem, o código
é o certo e o texto precisa ser corrigido.

O app **não passou por auditoria externa**. As regras têm testes automáticos em
[`vault.test.ts`](../src/lib/__tests__/vault.test.ts).

## Resumo

- Não existe servidor nem conta. Os dados ficam no aparelho, em um arquivo criptografado: o cofre.
- Com PIN, os dados só abrem com o PIN, com a biometria ou com o código de recuperação.
- Sem PIN, os dados também ficam criptografados, mas quem abrir o app vê tudo.
- Ninguém recupera os dados de quem perdeu o aparelho sem ter uma cópia de segurança.

## O que o app protege

| Situação | Com PIN | Sem PIN |
|---|---|---|
| Alguém pega o celular desbloqueado e abre o app bloqueado | Protege | Não protege |
| Alguém copia só o arquivo do cofre | Protege: falta a chave do aparelho | Protege: falta a chave do aparelho |
| Alguém tenta vários PINs na tela | O app aumenta a espera a cada erro | Não se aplica |
| Alguém altera o arquivo do cofre | O app percebe e não abre o arquivo alterado | Igual |
| Falta bateria no meio de uma gravação | A gravação anterior continua lá | Igual |
| Alguém encontra a cópia `.maxbackup` | Protege: precisa da senha da cópia | Igual |
| Invasão de um servidor do MAXFinance | Não existe servidor com seus dados | Igual |

## O que o app não protege

- **Aparelho com programa espião, root ou jailbreak.** Se o cofre estiver aberto, o programa pode ler a tela e a memória.
- **PIN curto e cópia completa do aparelho.** Quem conseguir o arquivo **e** a chave do aparelho pode
  testar PINs em outro computador, sem a espera do app. Um PIN de 6 números tem 1 milhão de
  combinações. O Argon2id atrasa, mas não impede. Um PIN de 10 a 12 números ajuda muito.
- **Alguém olhando a tela.** O botão de esconder valores ajuda, mas não é uma trava.
- **Perda do aparelho sem cópia.** Também vale para apagar o app, limpar os dados do navegador ou formatar.
- **Senha da cópia esquecida.** Não existe "esqueci minha senha" para o arquivo `.maxbackup`.
- **Planilha CSV exportada.** Ela sai sem proteção, e o app avisa antes.
- **Quem controla o site publicado.** Veja abaixo.

### A versão web depende de quem publica

No navegador, o programa vem do endereço do site. Quem controlar a conta da hospedagem ou o domínio
pode publicar uma versão alterada, e ela teria acesso aos dados depois que a pessoa abrisse o cofre.
Isso vale para qualquer app web.

O app compara cada arquivo baixado com a lista da própria versão. Isso pega um download com defeito, mas não uma
publicação maliciosa. E o aviso de versão nova também não é uma trava: ela entra quando a pessoa aceita ou quando
fecha todas as janelas do app. A defesa de verdade é proteger as contas da hospedagem e do GitHub com verificação
em duas etapas.

No app instalado por APK ou pela loja, o programa só muda quando a pessoa instala outra versão.

## Como o cofre funciona

### O arquivo

Todos os dados ficam em um único documento. A cada mudança, o app grava o documento inteiro de novo.

```text
{ header: "texto", body: { iv, ct } }

header = { magic: "MAXFINANCE-COFRE", v: 1, vaultId, epoch, seq, slots }
body   = dados cifrados com a chave dos dados
```

- **Chave dos dados:** 256 bits, sorteada pelo aparelho.
- **Cifra:** AES-256-GCM, do próprio sistema (WebCrypto), com um vetor inicial novo de 12 bytes em cada gravação.
- **Autenticação:** o cabeçalho não é secreto, mas entra na conta. Mudar uma letra dele ou dos dados impede a abertura.
- **`slots`:** cópias da chave dos dados, cada uma trancada por um caminho diferente. Cada `slot` tem um
  sal próprio de 16 bytes e fica preso a este cofre e a este caminho.

| `slot` | Existe quando | O que abre |
|---|---|---|
| `device` | Não há PIN | A chave do aparelho |
| `pin` | Há PIN | O PIN **e** a chave do aparelho, juntos |
| `recovery` | Há PIN | O código de recuperação |
| `biometric` | A biometria foi ativada | Um segredo liberado pela biometria |

### A chave do aparelho

É uma chave de 256 bits que fica fora do arquivo. Ela faz uma cópia do arquivo ser inútil em outro lugar.

- **Android:** guardada pelo app com uma chave do Android Keystore.
- **iPhone:** guardada no Keychain, só com o aparelho desbloqueado, só neste aparelho e fora do iCloud.
- **Navegador:** guardada no IndexedDB como chave não exportável. O JavaScript usa a chave, mas não
  consegue ler. O navegador ainda a grava no disco, então quem copiar o perfil inteiro do navegador
  leva o arquivo e a chave. Por isso o PIN importa mais no computador, junto com a criptografia de
  disco do sistema.

### O PIN

- De 6 a 12 números. O app recusa repetidos (`111111`), sequências (`123456`) e blocos repetidos (`121212`).
- O PIN passa pelo **Argon2id** com 64 MiB de memória, 3 passagens e 1 linha. O resultado é combinado com
  a chave do aparelho (HMAC-SHA-256) e vira uma chave (HKDF-SHA-256).
- **Espera depois de erros:** quatro erros sem espera. Depois, 30 segundos, 1 minuto, 5 minutos, 15 minutos e 1 hora.
  A contagem acontece antes do teste, então fechar o app no meio não zera nada.
- O app **nunca apaga os dados** por excesso de erros. Uma criança brincando com o celular não destrói nada.
- **Limite conhecido:** atrasar o relógio recomeça a espera, mas adiantar o relógio pula a espera.
- Trocar ou tirar o PIN sorteia outra chave, cifra tudo de novo e apaga as gravações antigas. A biometria
  precisa ser ativada outra vez.

### O código de recuperação

- São 24 letras e números sorteados (120 bits), sem os caracteres que se confundem.
- Serve para quem esqueceu o PIN. O app abre, pede um PIN novo e mostra **um código novo**. O antigo deixa de valer.
- Enquanto a pessoa não confirmar que guardou o código, o app mostra um aviso no Início e em Configurações.
- Ele não depende da chave do aparelho. **O arquivo do cofre junto com o código abre em qualquer lugar.** Guarde o
  código longe do aparelho, em papel ou em um gerenciador de senhas.

### A biometria

A biometria não é só um "sim ou não" na tela. Ela libera um segredo, e o segredo abre a chave.

- **App Android e iPhone:** segredo de 32 bytes no Keystore ou no Keychain. Se alguém cadastrar outro rosto ou dedo,
  o segredo deixa de valer e o app pede o PIN.
- **Navegador:** chave de acesso (passkey) com a extensão PRF. Só aparece em navegadores que aceitam. O sistema pode
  aceitar o código do aparelho no lugar do rosto ou do dedo, e pode sincronizar a chave de acesso com a conta da
  pessoa, como nas Chaves do iCloud. Mesmo assim, ela só serve junto com o arquivo do cofre.
- O PIN continua valendo. A biometria pode ser desligada a qualquer momento.

### Gravação

1. O app cifra tudo e grava uma "geração" nova, com número maior que o da anterior.
2. Se outra janela gravou antes, o app relê e refaz a mudança por cima.
3. Ele lê a geração de volta e compara. Só então diz que salvou.
4. Ficam guardadas as três gerações mais novas.

Se a mais nova estiver danificada, no conteúdo ou nas chaves, o app abre a anterior e avisa. Isso só vale para gerações
com as mesmas chaves: um PIN antigo nunca volta a abrir. Se existir arquivo, mas nenhum puder ser lido, ele mostra a tela
de cofre danificado. Ele nunca finge que é um app novo.

Se o arquivo está inteiro e quem não entendeu foi o app (versão antiga lendo dados novos), ele pede para atualizar. Não
volta no tempo e não oferece apagar.

Restaurar uma cópia por cima de um cofre trancado usa a mesma chave do aparelho. Se faltar espaço ou bateria no meio, o
cofre antigo continua abrindo com o PIN dele.

**Limite conhecido:** quem consegue mexer nos arquivos do app pode apagar a gravação mais nova e fazer o app voltar para
uma das duas anteriores. O app percebe um arquivo alterado, mas não percebe um arquivo que sumiu.

### Bloqueio

- Só existe com PIN. Ao bloquear, o app descarta a chave e os dados que estavam na memória.
- Bloqueia depois de um tempo em segundo plano. O padrão é 1 minuto, e a pessoa pode escolher de "na hora" a 15 minutos.
- Bloqueia também depois de 5 minutos sem toque, com o app aberto.
- Vale em todas as páginas, inclusive na Política de Privacidade.
- Usa o relógio, e não um cronômetro, porque o iPhone congela os cronômetros em segundo plano. Se o relógio andar para
  trás, o app bloqueia.
- Enquanto uma janela do sistema está aberta (escolher arquivo, compartilhar, Face ID), o bloqueio espera no máximo 5
  minutos. Com o código de recuperação na tela, no máximo 10.
- Em segundo plano, a tela fica coberta. No Android, o app também bloqueia captura de tela. No iPhone, a
  captura feita pela própria pessoa continua possível.
- **Limite conhecido:** o JavaScript não garante quando a memória é apagada de verdade. O app limpa as chaves que
  controla, mas não consegue limpar todo texto temporário.

### Cópia de segurança (`.maxbackup`)

- Usa uma senha própria, diferente do PIN: pelo menos 12 caracteres. O app recusa palavras muito comuns, sequências e
  repetições, e pode sortear uma senha de 80 bits.
- Mesmos parâmetros do Argon2id, HKDF-SHA-256 e AES-256-GCM, com sal novo em cada cópia.
- Não depende do aparelho. É assim que os dados passam para um celular novo.
- **Cofre conferido:** o app abre a cópia de verdade e compara o resumo SHA-256 com o que foi salvo.

### Apagar tudo

O app apaga primeiro a chave do aparelho e depois os arquivos. Se sobrar algum pedaço no disco, ele não abre mais com
o PIN: só abriria com o código de recuperação. As cópias `.maxbackup` que a pessoa guardou continuam existindo.

## O que o app faz para não vazar

- **CSP:** a página só carrega e só conecta com o próprio endereço (`connect-src 'self'`). Está no HTML e nos cabeçalhos da hospedagem.
- **Android sem internet:** o app não pede `INTERNET`. O sistema bloqueia qualquer conexão dele.
- **Fora da cópia do sistema:** no Android, a cópia automática está desligada. No iPhone, a chave do aparelho não vai para o iCloud.
- **Sem rastreadores:** não há analytics, anúncios, fontes externas nem registro de erros enviado para fora.
- **Lembretes discretos:** a notificação não mostra valor nem nome de conta.
- **Conferência automática:** `scripts/check-out.mjs` procura endereços externos, `eval`, mapas de código e páginas
  sem CSP na versão final. Os testes do GitHub também procuram falhas conhecidas nas bibliotecas.

O navegador ainda baixa os arquivos do app da hospedagem. A hospedagem vê o endereço IP de quem acessa, como em
qualquer site. Ela não recebe os dados financeiros.

## Recomendações para quem usa

1. Crie um PIN com mais de 6 números.
2. Guarde o código de recuperação fora do celular.
3. Faça uma cópia de segurança, confira no app e guarde em outro lugar.
4. Mantenha o sistema atualizado e o aparelho com senha.
5. Antes de trocar de celular ou apagar o app, faça uma cópia nova.
