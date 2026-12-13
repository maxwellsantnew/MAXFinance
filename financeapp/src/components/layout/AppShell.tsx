import Link from 'next/link'
import { useRouter } from 'next/router'
import type { ReactNode } from 'react'
import { ArrowLeftRight, Bell, Bot, CalendarCheck, Landmark, LayoutDashboard, PieChart, Settings } from 'lucide-react'
import { useMonthHref } from '@/hooks/useSelectedMonth'
import { currentMonthKey } from '@/lib/dates'
import { useMonth, useSession } from '@/lib/queries'
import LegacyImportPrompt from './LegacyImportPrompt'
import OfflineBanner from './OfflineBanner'
import TermsGate from './TermsGate'
import MonthSelector from '@/components/MonthSelector'

export const NAV_ITEMS = [
  { href: '/', label: 'Início', icon: LayoutDashboard },
  { href: '/gastos', label: 'Gastos', icon: ArrowLeftRight },
  { href: '/contas', label: 'Contas', icon: CalendarCheck },
  { href: '/bancos', label: 'Bancos', icon: Landmark },
  { href: '/planilha', label: 'Planilha', icon: PieChart },
  { href: '/finbot', label: 'FinBot', icon: Bot },
] as const

interface AppShellProps {
  children: ReactNode
  /** Mostra o seletor de mês no topo (Início, Gastos, Contas e Planilha). */
  monthSelector?: boolean
  /** Tela cheia sem rolagem da página (chat). */
  fullHeight?: boolean
}

export default function AppShell({ children, monthSelector = false, fullHeight = false }: AppShellProps) {
  const router = useRouter()
  const href = useMonthHref()
  const session = useSession()
  const ready = session.isSuccess && !session.data.mfaPending
  const current = useMonth(currentMonthKey(), ready)
  const overdueCount = current.data?.overdue.length ?? 0

  if (session.isSuccess && !session.data.mfaPending && !session.data.termsUpToDate) {
    return <TermsGate />
  }

  return (
    <div className="app-root">
      <div className="ambient" aria-hidden />

      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>

      <header className="app-topbar glass">
        <div className="flex items-center gap-2 min-w-0">
          <div className="brand-mark" aria-hidden>💎</div>
          <span className="font-bold text-sm gradient-text brand-name" style={{ fontFamily: 'var(--font-display)' }}>
            FinanceAI
          </span>
        </div>
        {monthSelector && <MonthSelector />}
        <div className="flex items-center gap-2">
          {overdueCount > 0 && (
            <Link href="/contas" className="pending-chip" aria-label={`${overdueCount} conta(s) atrasada(s)`}>
              <Bell size={12} aria-hidden />
              <span aria-hidden>{overdueCount}</span>
              <span className="pending-chip-text" aria-hidden>atrasada{overdueCount > 1 ? 's' : ''}</span>
            </Link>
          )}
          <Link href="/configuracoes" className="icon-btn" aria-label="Configurações">
            <Settings size={16} aria-hidden />
          </Link>
        </div>
      </header>

      <nav className="app-sidebar" aria-label="Menu principal">
        <div className="sidebar-brand">
          <div className="brand-mark" aria-hidden>💎</div>
          <span className="font-bold gradient-text" style={{ fontFamily: 'var(--font-display)' }}>FinanceAI</span>
        </div>
        {NAV_ITEMS.map(({ href: path, label, icon: Icon }) => {
          const active = router.pathname === path
          return (
            <Link key={path} href={href(path)} className="sidebar-link" aria-current={active ? 'page' : undefined}>
              <Icon size={18} aria-hidden />
              <span>{label}</span>
            </Link>
          )
        })}
        <Link href="/configuracoes" className="sidebar-link mt-auto" aria-current={router.pathname === '/configuracoes' ? 'page' : undefined}>
          <Settings size={18} aria-hidden />
          <span>Configurações</span>
        </Link>
      </nav>

      <main id="conteudo" className={fullHeight ? 'app-main app-main-full' : 'app-main'}>
        <OfflineBanner />
        {children}
      </main>

      <nav className="mobile-nav" aria-label="Menu principal">
        <div className="flex items-center justify-around px-1">
          {NAV_ITEMS.map(({ href: path, label, icon: Icon }) => {
            const active = router.pathname === path
            return (
              <Link key={path} href={href(path)} className="mobile-nav-link" aria-current={active ? 'page' : undefined}>
                <Icon size={18} aria-hidden />
                <span>{label}</span>
              </Link>
            )
          })}
        </div>
      </nav>

      {ready && <LegacyImportPrompt alreadyImported={!!session.data?.profile?.legacy_imported_at} />}
    </div>
  )
}
