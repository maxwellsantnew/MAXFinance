import { DM_Sans, Syne } from 'next/font/google'

// Fontes auto-hospedadas: o next/font baixa os arquivos no build e serve do
// próprio domínio, então o navegador do usuário não faz requisição ao Google.
export const syne = Syne({
  subsets: ['latin'],
  weight: ['400', '600', '700', '800'],
  display: 'swap',
})

export const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  style: ['normal', 'italic'],
  display: 'swap',
})
