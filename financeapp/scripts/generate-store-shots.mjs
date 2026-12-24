/**
 * Capturas de tela da Google Play, com as telas de verdade do app e dados inventados.
 *
 *   npx next dev -p 3100        # em outra janela: os dados de exemplo só existem no modo de desenvolvimento
 *   npm run store:shots -- pasta-de-saida
 *
 * Regras da loja seguidas aqui: 1080 x 1920 (9:16), PNG, texto em menos de 20% da imagem,
 * sem "grátis", "melhor", "nº 1" nem convite para baixar, e sem desenho de celular em volta.
 */
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const SAIDA = process.argv[2] ?? 'capturas'
const BASE = process.env.BASE_URL ?? 'http://localhost:3100'
const PIN = '482915'
const TELA = { width: 400, height: 680 }
const CARTAO = 936

const semAviso = 'nextjs-portal{display:none!important}*{caret-color:transparent!important}'
const planos = (aba) => async (p) => { await ir(p, 'Planos'); await p.getByRole('tab', { name: aba }).click() }
const ir = (p, nome) => p.getByRole('navigation').getByRole('link', { name: nome }).last().click()
/** Rola até o elemento ficar logo abaixo da barra de cima. */
const subir = (p, alvo) => alvo.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 76))

const TELAS = [
  { arquivo: '1-livre-ate-o-salario', frase: 'Quanto dá para gastar até o salário', abrir: (p) => ir(p, 'Início') },
  {
    arquivo: '2-posso-comprar', frase: 'Teste a compra antes de fazer',
    abrir: async (p) => {
      await planos('Posso comprar?')(p)
      await p.getByLabel('Quanto custa, no total?').fill('1.200,00')
      await p.getByRole('button', { name: '6x', exact: true }).click()
      await p.evaluate(() => document.activeElement?.blur())
      await subir(p, p.getByText('Quanto custa, no total?'))
    },
  },
  { arquivo: '3-linha-da-liberdade', frase: 'Veja quando cada dívida acaba', abrir: planos('Liberdade') },
  { arquivo: '4-contas-do-mes', frase: 'O que já pagou e o que falta', abrir: (p) => ir(p, 'Contas') },
  { arquivo: '6-planilha', frase: 'Entenda para onde o dinheiro foi', abrir: async (p) => { await ir(p, 'Planilha'); await subir(p, p.getByRole('heading', { name: 'Gastos por categoria' })) } },
  {
    arquivo: '7-cores', frase: 'Cores e telas do seu jeito',
    abrir: async (p) => { await p.getByRole('link', { name: 'Configurações' }).first().click(); await subir(p, p.getByRole('heading', { name: 'Aparência' })) },
  },
  { arquivo: '8-metas', frase: 'Metas que cabem no seu mês', abrir: planos('Metas') },
]

mkdirSync(SAIDA, { recursive: true })
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
async function abrirPagina(opcoes) {
  const pagina = await (await navegador.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', colorScheme: 'light', ...opcoes })).newPage()
  pagina.setDefaultTimeout(15_000)
  // O botão de depuração do Next cobre o menu.
  await pagina.addInitScript((css) => addEventListener('DOMContentLoaded', () => { document.head.append(Object.assign(document.createElement('style'), { textContent: css })) }), semAviso)
  return pagina
}
const CELULAR = { viewport: TELA, deviceScaleFactor: CARTAO / TELA.width, isMobile: true, hasTouch: true }

async function capturar(p) {
  // Espera as animações de entrada e os gráficos.
  await p.waitForTimeout(1600)
  return (await p.screenshot()).toString('base64')
}

/** Monta a imagem final em uma página do próprio app, para usar as fontes da marca. */
async function montar(montagem, { arquivo, frase }, imagem) {
  await montagem.evaluate(async ({ imagem, frase, CARTAO }) => {
    document.body.innerHTML = `
      <div style="position:fixed;inset:0;z-index:9999;background:#06231F;overflow:hidden">
        <h1 style="position:absolute;left:72px;right:72px;top:0;height:300px;margin:0;display:flex;align-items:center;justify-content:center;text-align:center;
          font:700 72px/1.12 var(--font-display);letter-spacing:-.02em;color:#F7F4EC;text-wrap:balance"></h1>
        <img alt="" style="position:absolute;left:${(1080 - CARTAO) / 2}px;top:329px;width:${CARTAO}px;border-radius:44px 44px 0 0;box-shadow:0 0 0 10px #C8743C">
      </div>`
    document.querySelector('h1').textContent = frase
    const img = document.querySelector('img')
    img.src = `data:image/png;base64,${imagem}`
    await Promise.all([img.decode(), document.fonts.ready])
  }, { imagem, frase, CARTAO })
  await montagem.screenshot({ path: `${SAIDA}/${arquivo}.png` })
  console.log(`${arquivo}.png`)
}

const montagem = await abrirPagina({ viewport: { width: 1080, height: 1920 } })
await montagem.goto(`${BASE}/privacidade`)

// Telas com dados de exemplo.
const p = await abrirPagina(CELULAR)
await p.goto(BASE)
await p.getByRole('button', { name: 'Começar' }).waitFor()
await p.waitForFunction(() => window.__demo)
await p.evaluate(() => window.__demo())
await p.getByRole('button', { name: 'Dispensar lembrete por agora' }).click()
for (const tela of TELAS) {
  await p.evaluate(() => window.scrollTo(0, 0))
  await tela.abrir(p)
  await montar(montagem, tela, await capturar(p))
}

// Cofre trancado: precisa de um PIN de verdade.
const c = await abrirPagina(CELULAR)
const digitar = async () => {
  for (const n of PIN) await c.getByRole('button', { name: n, exact: true }).click()
  await c.locator('.sec-pin').getByRole('button').last().click()
}
await c.goto(BASE)
await c.getByRole('button', { name: 'Começar' }).waitFor()
await c.waitForFunction(() => window.__demo)
await c.evaluate(() => window.__demo())
await c.getByRole('link', { name: 'Configurações' }).first().click()
await c.getByRole('button', { name: /Criar PIN/ }).first().click()
await digitar()
await c.getByText('Digite o mesmo PIN de novo').waitFor()
await digitar()
await c.getByRole('img', { name: /^Código:/ }).waitFor({ timeout: 60_000 })
await c.goto(BASE)
await c.getByRole('heading', { name: 'Seu cofre está trancado' }).waitFor()
for (const n of PIN.slice(0, 4)) await c.getByRole('button', { name: n, exact: true }).click()
await montar(montagem, { arquivo: '5-cofre-trancado', frase: 'Só você abre: PIN ou digital' }, await capturar(c))

await navegador.close()
