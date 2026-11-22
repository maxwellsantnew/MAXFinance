import dynamic from 'next/dynamic'
import AppShell from '@/components/layout/AppShell'

const AIChat = dynamic(() => import('@/components/AIChat'), { ssr: false })

export default function Page() {
  return (
    <AppShell fullHeight>
      <AIChat />
    </AppShell>
  )
}
