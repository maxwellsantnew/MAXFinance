# Pacote da Google Play

Este guia é a parte técnica: montar, testar e assinar o `.aab`. O passo a passo do Play Console e os textos da loja
ficam em um documento separado do projeto.

## Como o pacote sai

O arquivo [`android-loja.yml`](../../.github/workflows/android-loja.yml) roda a cada envio para `feat/play-store`:

1. **Monta** o `.aab` sem assinatura e confere: sem permissão de internet, sem ID de publicidade, Android 16 (API 36).
2. **Testa** o conteúdo do pacote em um Android 16 e em um Android 13 virtuais. O roteiro está em
   [`tests/android`](../tests/android): criar PIN, registrar um gasto, fechar à força, errar o PIN, instalar por cima e reiniciar.
   Os dados precisam continuar lá em todos os casos.
3. **Guarda** tudo em um rascunho de versão, em **Releases**. Rascunho só aparece para quem pode escrever no repositório.

## Assinar

A chave de envio **não está no repositório nem no GitHub**. Com ela no computador:

```bash
jarsigner -keystore maxfinance-envio.jks -sigalg SHA256withRSA -digestalg SHA-256 \
  -signedjar maxfinance.aab maxfinance-sem-assinatura.aab maxfinance
jarsigner -verify maxfinance.aab
```

O `jarsigner` vem com o Java (JDK) e pede a senha na hora. Não escreva a senha no comando: ela ficaria no histórico do terminal.

## Duas chaves diferentes

| Chave | Quem guarda | Se perder |
|---|---|---|
| De envio | Você | O dono da conta pede outra no Play Console |
| De assinatura do app | O Google | Não acontece com você |

Por isso, um APK assinado por você e o app baixado da loja têm assinaturas diferentes: **um não atualiza o outro**.
Para trocar, faça uma cópia de segurança, desinstale, instale o da loja e restaure.

## A cada versão nova

1. Aumente `versionCode` (1, 2, 3...) e, se quiser, `versionName` em [`android/app/build.gradle`](../android/app/build.gradle).
   A loja recusa um `versionCode` repetido, mesmo em teste.
2. Envie para `feat/play-store`, espere os testes e assine o pacote novo.

## Capturas de tela da loja

```bash
npx next dev -p 3100              # em uma janela
npm run store:shots -- capturas   # em outra
```

São telas de verdade com dados inventados de [`demo.ts`](../src/lib/demo.ts). Não use nome nem cor de banco real nelas.
