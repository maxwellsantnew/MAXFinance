# MAXFinance (FinanceAI)

Para aquele que sabe que valor é igual seu tempo e o valoriza.

App web de controle financeiro pessoal: gastos, entradas, contas fixas, bancos,
cartões, gráficos e um assistente com IA (FinBot).

O código do app fica em [`financeapp/`](financeapp/) (Next.js 15 com Pages Router,
TypeScript, Tailwind e Zustand).

Funciona no navegador, instalado como PWA (Windows, Linux, macOS) e como **app de
celular Android e iOS** com Capacitor. Veja [`financeapp/docs/app-mobile.md`](financeapp/docs/app-mobile.md).

## Como rodar localmente

Requisitos: Node.js 20 ou mais recente.

```bash
cd financeapp
cp .env.example .env.local   # preencha as variáveis
npm install
npm run dev                  # http://localhost:3000
```

Outros comandos (dentro de `financeapp/`):

| Comando | O que faz |
|---|---|
| `npm run build` | build de produção |
| `npm run start` | serve o build de produção |
| `npm run lint` | ESLint |
| `npm run typecheck` | checagem de tipos do TypeScript |
| `npm run audit:prod` | `npm audit` só das dependências de produção |
| `npm run mobile:sync` | atualiza os projetos Android e iOS (precisa de Node.js 22+) |
| `npm run mobile:android` | abre o projeto Android no Android Studio |
| `npm run mobile:ios` | abre o projeto iOS no Xcode (só no Mac) |

## Variáveis de ambiente

Veja [`financeapp/.env.example`](financeapp/.env.example).

| Variável | Onde é usada | Observação |
|---|---|---|
| `ANTHROPIC_API_KEY` | servidor | chave da API da Anthropic para o FinBot. Nunca use `NEXT_PUBLIC_`. |
| `ANTHROPIC_MODEL` | servidor | modelo do FinBot. Padrão: `claude-haiku-5-5`. |
| `NEXT_PUBLIC_APP_URL` | cliente e servidor | URL pública do app. |

## Deploy (Vercel)

O projeto na Vercel usa **Root Directory = `financeapp/`**. O `financeapp/vercel.json`
define os comandos de build e instalação. Configure as variáveis de ambiente acima em
*Project Settings → Environment Variables*.
