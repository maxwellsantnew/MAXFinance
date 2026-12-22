import { expect, test, type Page } from '@playwright/test'
import { begin, PIN, typePin } from './app'

const HOUR = 3_600_000
const locked = (page: Page) => page.getByRole('group', { name: 'Digite o PIN' })

/** Relógio e visibilidade controlados pelo teste. Os timers ficam congelados em segundo plano, como no iPhone. */
async function fakeSystem(page: Page) {
  await page.clock.install()
  await page.addInitScript(() => {
    let state = 'visible'
    Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => state })
    Object.assign(window, { mostrar: (next: string) => { state = next; document.dispatchEvent(new Event('visibilitychange')) } })
  })
}
const show = (page: Page, state: 'visible' | 'hidden') => page.evaluate((s) => (window as unknown as { mostrar: (s: string) => void }).mostrar(s), state)
async function leaveFor(page: Page, ms: number) {
  const now = await page.evaluate(() => Date.now())
  await show(page, 'hidden')
  await expect(page.locator('.privacy-cover')).toBeVisible()
  await page.clock.setSystemTime(now + ms)
  await show(page, 'visible')
  await expect(page.locator('.privacy-cover')).toBeHidden()
}

test.beforeEach(({ page }) => fakeSystem(page))

test('sair por pouco tempo não bloqueia; por muito tempo, bloqueia', async ({ page }) => {
  await begin(page, { pin: PIN })
  await leaveFor(page, 20_000)
  await expect(page.getByRole('heading', { name: /Ana/ })).toBeVisible()
  await leaveFor(page, 3 * HOUR)
  await expect(locked(page)).toBeVisible()
  expect(await page.content()).not.toContain('Conta principal')
})

test('a Política de Privacidade não deixa o cofre aberto por trás', async ({ page }) => {
  await begin(page, { pin: PIN })
  await page.locator('a[href="/configuracoes"]').first().click()
  await page.locator('a[href="/privacidade"]').first().click()
  await page.waitForURL('**/privacidade')
  await leaveFor(page, 3 * HOUR)
  // Volta por dentro do app, sem recarregar: o cofre continuaria na memória.
  await page.getByRole('banner').getByText(/^\s*Voltar/).click()
  await expect(locked(page)).toBeVisible()
})

test('atrasar o relógio do aparelho não mantém o cofre aberto', async ({ page }) => {
  await begin(page, { pin: PIN })
  await leaveFor(page, -24 * HOUR)
  await expect(locked(page)).toBeVisible()
})

test('app fechado com o código na tela: avisa que falta guardar e some depois de resolver', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Começar' }).click()
  await page.getByLabel(/Seu nome ou apelido/).fill('Ana')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Nome da conta').fill('Conta principal')
  await page.getByLabel('Quanto tem nela hoje?').fill('1500')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'Pular por enquanto' }).click()
  await page.getByRole('button', { name: /Criar PIN/ }).click()
  await typePin(page, PIN)
  await typePin(page, PIN)
  const code = page.getByRole('img', { name: /^Código:/ })
  await expect(code).toBeVisible({ timeout: 30_000 })
  // Três horas fora com o código na tela: ele não pode continuar aparecendo.
  await leaveFor(page, 3 * HOUR)
  await expect(locked(page)).toBeVisible()
  await expect(code).toBeHidden()

  await typePin(page, PIN)
  await page.getByText('Falta guardar seu código de recuperação').waitFor()
  await page.getByRole('link', { name: 'Resolver' }).click()
  await page.getByRole('button', { name: 'Criar um código novo' }).click()
  await typePin(page, PIN)
  const next = ((await code.getAttribute('aria-label', { timeout: 30_000 })) ?? '').replace(/^Código:|[^A-Z0-9]/g, '')
  await page.getByRole('checkbox').check()
  await page.getByLabel(/4 últimos caracteres/).fill(next.slice(-4))
  await page.getByRole('dialog').getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByText('Falta guardar o código')).toBeHidden()

  // Colar o texto inteiro que o app compartilha também funciona.
  await page.reload()
  await page.getByRole('button', { name: 'Esqueci o PIN' }).click()
  const field = page.getByRole('textbox').first()
  await field.fill(`Código de recuperação do MAXFinance: ${next.match(/.{4}/g)?.join('-')}`)
  await expect(field).toHaveValue(next.match(/.{4}/g)?.join('-') as string)
})
