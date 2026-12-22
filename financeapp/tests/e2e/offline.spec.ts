import { expect, test } from '@playwright/test'
import { addExpense, begin, watch } from './app'

const PAGES = ['/', '/gastos', '/contas', '/bancos', '/planos', '/planilha', '/configuracoes', '/importar', '/privacidade', '/termos']

test('abre todas as telas e guarda lançamentos sem internet', async ({ page, context }) => {
  const problems = watch(page)
  await begin(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(1)

  await context.setOffline(true)
  for (const path of PAGES) {
    await page.goto(path)
    await expect(page.locator('h1').first()).toBeVisible()
  }
  await page.goto('/')
  await addExpense(page, 'Padaria sem internet', '12,50')
  await page.reload()
  await expect(page.getByText('Padaria sem internet')).toBeVisible()
  await page.goto('/bancos')
  await expect(page.getByText('1.487,50').first()).toBeVisible()
  await page.goto('/endereco-que-nao-existe')
  await expect(page.locator('h1')).toBeVisible()
  expect(problems.filter((p) => !p.includes('404'))).toEqual([])
})
