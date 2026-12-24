import { expect, type Page } from '@playwright/test'

export const PIN = '482915'

/** Vigia a página: nenhum pedido para fora do app, nenhum erro e nada barrado pela política de segurança. */
export function watch(page: Page) {
  const problems: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (!['localhost', ''].includes(url.hostname)) problems.push(`pedido para fora: ${r.url()}`)
  })
  page.on('pageerror', (e) => problems.push(`erro: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`)
  })
  return problems
}

export async function typePin(page: Page, pin: string) {
  await expect(page.getByRole('group', { name: 'Digite o PIN' })).toBeVisible()
  for (const digit of pin) await page.getByRole('button', { name: digit, exact: true }).click()
  await page.locator('.sec-pin').getByRole('button').last().click()
}

/** Primeira abertura: conta com R$ 1.500,00 e salário de R$ 3.000,00. Devolve o código de recuperação, se criou PIN. */
export async function begin(page: Page, options: { pin?: string } = {}): Promise<string | null> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Começar' }).click()
  await page.getByLabel(/Seu nome ou apelido/).fill('Ana')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Nome da conta').fill('Conta principal')
  await page.getByLabel('Quanto tem nela hoje?').fill('1500')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Quanto você recebe').fill('3000')
  await page.getByLabel('Dia do mês').fill('5')
  await page.getByRole('button', { name: 'Continuar' }).click()
  if (!options.pin) {
    await page.getByRole('button', { name: 'Deixar para depois' }).click()
    await expect(page.getByRole('heading', { name: /Ana/ })).toBeVisible()
    return null
  }
  await page.getByRole('button', { name: /Criar PIN/ }).click()
  await typePin(page, options.pin)
  await typePin(page, options.pin)
  const code = (await page.getByRole('img', { name: /^Código:/ }).getAttribute('aria-label', { timeout: 30_000 })) ?? ''
  const plain = code.replace(/^Código:|[^A-Z0-9]/g, '')
  await page.getByRole('checkbox').check()
  await page.getByLabel(/4 últimos caracteres/).fill(plain.slice(-4))
  await page.locator('form').getByRole('button').last().click()
  const later = page.getByRole('button', { name: 'Agora não' })
  await expect(later.or(page.getByRole('heading', { name: /Ana/ }))).toBeVisible()
  if (await later.isVisible()) await later.click()
  await expect(page.getByRole('heading', { name: /Ana/ })).toBeVisible()
  return plain
}

/** Tudo que o navegador guarda deste app, como texto. */
export function stored(page: Page) {
  return page.evaluate(async () => {
    const out: string[] = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), document.cookie]
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name as string)
        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })
      for (const store of db.objectStoreNames) {
        const rows = await new Promise<unknown[]>((resolve) => {
          const all = db.transaction(store).objectStore(store).getAll()
          all.onsuccess = () => resolve(all.result)
        })
        out.push(JSON.stringify(rows))
      }
      db.close()
    }
    return out.join('\n')
  })
}

export async function addExpense(page: Page, description: string, amount: string) {
  // Pelo menu, sem recarregar: recarregar bloqueia quando há PIN.
  await page.getByRole('navigation').getByRole('link', { name: 'Gastos' }).last().click()
  await page.getByRole('button', { name: /^Novo/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Valor').fill(amount)
  await dialog.getByLabel('Descrição').fill(description)
  await dialog.getByRole('button', { name: /outros/ }).click()
  await dialog.getByRole('button', { name: /Confirmar lançamento|Registrar|Salvar/ }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(description)).toBeVisible()
}
