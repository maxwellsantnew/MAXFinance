import { expect, test } from '@playwright/test'
import { addExpense, begin, PIN, stored, typePin, watch } from './app'

test('com PIN: nada legível no aparelho, bloqueia ao recarregar e só abre com o PIN certo', async ({ page }) => {
  const problems = watch(page)
  const code = await begin(page, { pin: PIN })
  expect(code).toHaveLength(24)
  await addExpense(page, 'Segredo do dentista', '333,21')

  const raw = await stored(page)
  expect(raw).toContain('MAXFINANCE-COFRE')
  for (const secret of ['Segredo', 'dentista', '33321', 'Conta principal', 'Salário', 'Ana', PIN, code as string]) expect(raw).not.toContain(secret)

  await page.reload()
  await expect(page.getByRole('group', { name: 'Digite o PIN' })).toBeVisible()
  expect(await page.content()).not.toContain('Segredo do dentista')
  await typePin(page, '739164')
  await expect(page.getByText(/PIN incorreto/).first()).toBeVisible()
  await typePin(page, PIN)
  await expect(page.getByText('Segredo do dentista')).toBeVisible()
  expect(problems).toEqual([])
})

test('sem PIN: os dados continuam criptografados no aparelho', async ({ page }) => {
  await begin(page)
  await addExpense(page, 'Presente surpresa', '89,90')
  const raw = await stored(page)
  expect(raw).toContain('MAXFINANCE-COFRE')
  for (const secret of ['Presente', 'surpresa', 'Conta principal']) expect(raw).not.toContain(secret)
})

test('esqueci o PIN: o código abre, troca o PIN e deixa de valer', async ({ page }) => {
  const code = (await begin(page, { pin: PIN })) as string
  await page.reload()
  await page.getByRole('button', { name: 'Esqueci o PIN' }).click()
  await page.getByRole('textbox').first().fill(code)
  await page.getByRole('button', { name: 'Continuar' }).click()
  await typePin(page, '907351')
  await typePin(page, '907351')
  await expect(page.getByRole('img', { name: /^Código:/ })).toBeVisible({ timeout: 30_000 })
  const next = ((await page.getByRole('img', { name: /^Código:/ }).getAttribute('aria-label')) ?? '').replace(/^Código:|[^A-Z0-9]/g, '')
  expect(next).toHaveLength(24)
  expect(next).not.toBe(code)
})

test('a página não consegue falar com outro endereço nem rodar código de fora', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const request = await fetch('https://example.com/').then(() => 'passou', () => 'barrado')
    const script = document.createElement('script')
    script.textContent = 'window.invadido = true'
    document.head.append(script)
    const image = await new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve('passou')
      img.onerror = () => resolve('barrado')
      img.src = 'https://example.com/pixel.png'
    })
    return { request, image, script: 'invadido' in window ? 'passou' : 'barrado' }
  })
  expect(result).toEqual({ request: 'barrado', image: 'barrado', script: 'barrado' })
})
