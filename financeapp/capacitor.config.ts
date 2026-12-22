import type { CapacitorConfig } from '@capacitor/cli'

/**
 * App de celular (Android e iOS) com Capacitor.
 *
 * O app leva dentro dele todos os arquivos de `out/` (gerados por `npm run build`) e
 * nunca abre um site: não existe `server.url`. No Android ele nem tem permissão de
 * usar a internet (veja android/app/src/main/AndroidManifest.xml).
 *
 * Depois de mudar qualquer coisa aqui ou no código: `npm run mobile:sync`.
 */
const PETROLEO = '#06231F'

const config: CapacitorConfig = {
  // Identidade do app nas lojas e no aparelho. Não mude depois de publicar: viraria outro app, sem os dados.
  appId: 'com.maxwellsantnew.maxfinance',
  appName: 'MAXFinance',
  webDir: 'out',
  backgroundColor: PETROLEO,
  // As mensagens de depuração do Capacitor podem mostrar respostas dos plugins, como a chave do aparelho.
  loggingBehavior: 'none',
  ios: {
    // O CSS já cuida das bordas da tela com env(safe-area-inset-*).
    contentInset: 'never',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      // Relógio e bateria escuros no tema claro e claros no escuro, conforme o sistema.
      style: 'DEFAULT',
    },
    SplashScreen: {
      // Tempo máximo. src/lib/native.ts fecha antes, assim que o app está pronto.
      launchShowDuration: 3000,
      launchAutoHide: true,
      backgroundColor: PETROLEO,
      showSpinner: false,
    },
    LocalNotifications: {
      // Ícone de uma cor só, como o Android exige na barra de status.
      smallIcon: 'ic_stat_maxfinance',
      iconColor: '#C8743C',
    },
  },
}

export default config
