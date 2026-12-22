import Head from 'next/head'
import Link from 'next/link'
import { LogoMark } from '@/components/brand/Logo'

export default function NotFoundPage() {
  return (
    <main className="gate">
      <Head><title>Página não encontrada · MAXFinance</title></Head>
      <LogoMark size={72} />
      <h1 className="text-xl font-bold">Esta página não existe</h1>
      <p className="text-sm text-soft">O endereço pode ter mudado ou ter sido digitado errado. Seus dados continuam guardados.</p>
      <Link href="/" className="btn-primary w-full flex items-center justify-center">Ir para o Início</Link>
    </main>
  )
}
