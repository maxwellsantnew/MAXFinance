import localFont from 'next/font/local'

// Fontes guardadas no próprio repositório (licença OFL, arquivos em src/fonts).
// O build não depende mais de baixar nada do Google Fonts, que falhava às vezes,
// e quem usa o app não faz nenhuma requisição externa.
export const display = localFont({
  src: '../fonts/bricolage-grotesque-latin-wght-normal.woff2',
  weight: '200 800',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
})

export const body = localFont({
  src: '../fonts/dm-sans-latin-wght-normal.woff2',
  weight: '100 1000',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
})
