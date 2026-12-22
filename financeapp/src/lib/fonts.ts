import { Bricolage_Grotesque, DM_Sans } from 'next/font/google'

// Fontes auto-hospedadas: o next/font baixa os arquivos no build e eles vão
// junto com o app. Quem usa não faz nenhuma requisição ao Google.
export const display = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  display: 'swap',
})

export const body = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
})
