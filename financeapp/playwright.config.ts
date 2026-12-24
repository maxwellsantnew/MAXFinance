import { defineConfig, devices } from '@playwright/test'

/**
 * Testes do app pronto (out/), com a mesma política de segurança da publicação.
 * Antes: npm run build. Se o Chromium do Playwright não estiver instalado,
 * aponte CHROMIUM_PATH para outro Chromium.
 */
const PORT = 3200

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    actionTimeout: 10_000,
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [{ name: 'celular', use: { ...devices['Pixel 7'], viewport: { width: 393, height: 852 } } }],
  webServer: { command: 'node scripts/serve-out.mjs', url: `http://localhost:${PORT}`, env: { PORT: String(PORT) }, reuseExistingServer: false },
})
