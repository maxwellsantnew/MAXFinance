import type { CapacitorConfig } from '@capacitor/cli'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * App de celular (Android e iOS) com Capacitor.
 *
 * O MAXFinance depende do servidor (rotas /api, login com cookie httpOnly e
 * Supabase com RLS). Por isso o app nativo abre a versão publicada na Vercel
 * dentro de uma WebView, em vez de empacotar só os arquivos estáticos.
 * Assim web e celular usam o mesmo código, a mesma conta e os mesmos dados.
 *
 * Para apontar para outro endereço (por exemplo, um deploy de teste ou o
 * `npm run dev` no seu PC), troque o endereço em mobile/server.json ou defina CAP_SERVER_URL antes do sync:
 *   CAP_SERVER_URL=http://192.168.0.10:3000 npm run mobile:sync
 */
const DEFAULT_SERVER_URL: string = JSON.parse(readFileSync(join(__dirname, 'mobile/server.json'), 'utf8')).url
const serverUrl = (process.env.CAP_SERVER_URL || DEFAULT_SERVER_URL).replace(/\/+$/, '')
const isHttp = serverUrl.startsWith('http://')

const config: CapacitorConfig = {
  appId: 'com.maxwellsantnew.maxfinance',
  appName: 'MAXFinance',
  // Página local mínima. Só aparece se o servidor não puder ser aberto.
  webDir: 'mobile/www',
  // Ajuda o servidor a saber que a visita veio do app (útil em logs).
  appendUserAgent: 'MAXFinanceApp',
  backgroundColor: '#0a0e1a',
  server: {
    url: serverUrl,
    // HTTP sem criptografia só é liberado para testar na rede local.
    cleartext: isHttp,
    androidScheme: 'https',
    // Tela local mostrada quando não há internet ou o servidor não responde.
    errorPath: 'erro.html',
  },
  android: {
    // A depuração da WebView (chrome://inspect) fica ligada só em builds de debug (padrão).
    allowMixedContent: false,
  },
  ios: {
    contentInset: 'never',
    // Necessário para o service worker (modo offline) funcionar no iPhone.
    // O domínio do app precisa estar em WKAppBoundDomains no ios/App/App/Info.plist.
    limitsNavigationsToAppBoundDomains: true,
  },
  plugins: {
    SystemBars: {
      // O CSS do app já usa env(safe-area-inset-*) com viewport-fit=cover.
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'DARK',
    },
    SplashScreen: {
      launchShowDuration: 2500,
      launchAutoHide: true,
      backgroundColor: '#0a0e1a',
      showSpinner: false,
      androidScaleType: 'CENTER_INSIDE',
    },
  },
}

export default config
