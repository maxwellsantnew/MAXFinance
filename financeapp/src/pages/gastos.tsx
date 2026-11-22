import AppShell from '@/components/layout/AppShell'
import TransactionsView from '@/components/transactions/TransactionsView'

export default function Page() {
  return (
    <AppShell monthSelector>
      <TransactionsView />
    </AppShell>
  )
}
