import AppShell from '@/components/layout/AppShell'
import BillsView from '@/components/bills/BillsView'

export default function Page() {
  return (
    <AppShell monthSelector>
      <BillsView />
    </AppShell>
  )
}
