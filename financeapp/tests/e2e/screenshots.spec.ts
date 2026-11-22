/**
 * Screenshots das telas principais em 4 tamanhos, no Chromium e no WebKit.
 * Uso: npm run screenshots   (salva em docs/screenshots/<navegador>/)
 * Os dados são fictícios, criados só para as imagens.
 */
import { test } from '@playwright/test'
import { addMonths, currentMonthKey, dateInMonth, todayLocal } from '../../src/lib/dates'
import { apiCall, signupNewUser } from './helpers'

const SIZES = [
  { name: 'iphone-se', width: 375, height: 667, touch: true },
  { name: 'iphone-15-pro', width: 393, height: 852, touch: true },
  { name: 'tablet', width: 768, height: 1024, touch: true },
  { name: 'desktop', width: 1440, height: 900, touch: false },
]

const PAGES = [
  { slug: 'inicio', path: '/' },
  { slug: 'gastos', path: '/gastos' },
  { slug: 'contas', path: '/contas' },
  { slug: 'bancos', path: '/bancos' },
  { slug: 'planilha', path: '/planilha' },
]

test.skip(!process.env.SCREENSHOTS, 'Rode com SCREENSHOTS=1 (npm run screenshots)')

test('screenshots das telas', async ({ browser, browserName }) => {
  test.setTimeout(300_000)
  const { context } = await signupNewUser(browser, 'Ana Demo')
  const r = context.request
  const month = currentMonthKey()
  const today = todayLocal()
  const prev = addMonths(month, -1)
  const upToToday = (date: string) => (date <= today ? date : today)

  const nubank = await apiCall<{ id: string }>(r, 'POST', '/api/accounts', {
    name: 'Nubank', institution: 'nubank', type: 'corrente', opening_balance_cents: 325000, opening_date: `${addMonths(month, -2)}-01`,
  })
  await apiCall(r, 'POST', '/api/accounts', {
    name: 'Poupança Itaú', institution: 'itau', type: 'poupanca', opening_balance_cents: 1250000, opening_date: `${addMonths(month, -2)}-01`,
  })
  const card = await apiCall<{ id: string }>(r, 'POST', '/api/cards', {
    name: 'Roxinho', limit_cents: 500000, closing_day: 3, due_day: 10, payment_account_id: nubank.id,
  })
  for (const [name, amount, day, category] of [['Aluguel', 180000, 10, 'moradia'], ['Internet', 9990, 15, 'moradia'], ['Academia', 11990, 5, 'saúde']] as const) {
    await apiCall(r, 'POST', '/api/recurring-bills', { name, amount_cents: amount, due_day: day, category, account_id: nubank.id, start_month: prev })
  }
  await apiCall(r, 'POST', '/api/recurring-incomes', { name: 'Salário', amount_cents: 650000, day: 5, account_id: nubank.id, start_month: prev })

  const expense = (description: string, amount: number, category: string, occurred_on: string, extra: Record<string, unknown>) =>
    apiCall(r, 'POST', '/api/transactions', { type: 'expense', description, amount_cents: amount, category, occurred_on, ...extra })
  const onAccount = { account_id: nubank.id, payment_method: 'pix' }
  const onCard = { card_id: card.id }
  for (const m of [addMonths(month, -2), prev, month]) {
    const day = (d: number) => upToToday(dateInMonth(m, d))
    await expense('Mercado', 48230, 'alimentação', day(3), onAccount)
    await expense('Uber', 3790, 'transporte', day(6), onAccount)
    await expense('Farmácia', 6450, 'saúde', day(9), onCard)
    await expense('Cinema', 6000, 'lazer', day(12), onCard)
    await expense('Curso de inglês', 29000, 'educação', day(14), onAccount)
  }
  await expense('Almoço', 4590, 'alimentação', today, onAccount)
  await apiCall(r, 'POST', '/api/transactions', {
    type: 'income', description: 'Freela de design', amount_cents: 120000, category: 'receita', occurred_on: today, account_id: nubank.id,
  })
  for (const m of [prev, month]) {
    const overview = await apiCall<{ bills: Array<{ id: string; bill: { name: string } }>; incomes: Array<{ id: string }> }>(r, 'GET', `/api/months/${m}`)
    for (const b of overview.bills) {
      if (m === month && b.bill.name === 'Aluguel') continue // deixa uma conta pendente no mês atual
      await apiCall(r, 'POST', `/api/bills/${b.id}/pay`, { paid_on: upToToday(dateInMonth(m, 5)), account_id: nubank.id })
    }
    for (const i of overview.incomes) {
      await apiCall(r, 'POST', `/api/incomes/${i.id}/receive`, { received_on: upToToday(dateInMonth(m, 5)), account_id: nubank.id })
    }
  }

  const state = await context.storageState()
  await context.close()

  for (const size of SIZES) {
    const ctx = await browser.newContext({
      storageState: state,
      viewport: { width: size.width, height: size.height },
      hasTouch: size.touch,
      locale: 'pt-BR',
      reducedMotion: 'reduce',
    })
    const page = await ctx.newPage()
    for (const p of PAGES) {
      await page.goto(p.path)
      await page.waitForLoadState('networkidle')
      await page.screenshot({ path: `docs/screenshots/${browserName}/${size.name}-${p.slug}.png` })
    }
    await page.goto('/gastos')
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: 'Novo', exact: true }).click()
    await page.getByRole('dialog').waitFor()
    await page.screenshot({ path: `docs/screenshots/${browserName}/${size.name}-novo-lancamento.png` })
    await ctx.close()
  }

  const loginCtx = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' })
  const login = await loginCtx.newPage()
  await login.goto('/login')
  await login.screenshot({ path: `docs/screenshots/${browserName}/iphone-15-pro-login.png` })
  await loginCtx.close()
})
