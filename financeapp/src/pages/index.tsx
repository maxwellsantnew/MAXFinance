import AppShell from '@/components/layout/AppShell'
import Dashboard from '@/components/Dashboard'

export default function Page() {
  return (
    <AppShell monthSelector>
      <Dashboard />
    </AppShell>
  )
}
