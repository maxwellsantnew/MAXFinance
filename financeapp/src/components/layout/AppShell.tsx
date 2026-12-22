import Link from 'next/link'
import { useRouter } from 'next/router'
import type { ReactNode } from 'react'
import { ArrowLeftRight, Bell, CalendarCheck, Eye, EyeOff, Landmark, LayoutDashboard, PieChart, Route, Settings } from 'lucide-react'
import { LogoMark, LogoName } from '@/components/brand/Logo'
import MonthSelector from '@/components/MonthSelector'
import { useMonthHref } from '@/hooks/useSelectedMonth'
import { currentMonthKey } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { applyUpdate, usePwa } from '@/lib/pwa'
import { useMonth, useSettings, useUpdateSettings } from '@/lib/queries'
import { useReminderSync } from '@/lib/reminders'
import { useUI } from '@/lib/store'
import { useVaultState } from '@/lib/vault/client'

/** `simple`: aparece também no modo simples. */
export const NAV_ITEMS = [
  { href: '/', label: 'Início', icon: LayoutDashboard, simple: true },
  { href: '/gastos', label: 'Gastos', icon: ArrowLeftRight, simple: true },
  { href: '/contas', label: 'Contas', icon: CalendarCheck, simple: true },
  { href: '/bancos', label: 'Bancos', icon: Landmark, simple: true },
  { href: '/planos', label: 'Planos', icon: Route, simple: true },
  { href: '/planilha', label: 'Planilha', icon: PieChart, simple: false },
] as const

interface AppShellProps {
  children: ReactNode
  /** Mostra o seletor de mês no topo (Início, Gastos, Contas e Planilha). */
  monthSelector?: boolean
}

export default function AppShell({ children, monthSelector = false }: AppShellProps) {
  const router = useRouter()
  const href = useMonthHref()
  const settings = useSettings().data
  const updateSettings = useUpdateSettings()
  const toast = useUI((s) => s.toast)
  const { updateReady } = usePwa()
  const { recovered } = useVaultState()
  useReminderSync()
  const overdueCount = useMonth(currentMonthKey()).data?.overdue.length ?? 0
  const items = NAV_ITEMS.filter((i) => i.simple || settings?.mode !== 'simples')
  const hidden = settings?.hide_values ?? false

  const toggleValues = () =>
    updateSettings.mutateAsync({ hide_values: !hidden }).catch((e) => toast(errorMessage(e), 'error'))

  return (
    <div className="app-root">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>

      <header className="app-topbar glass">
        <div className="flex items-center gap-2 min-w-0">
          <LogoMark className="brand-mark" />
          <LogoName className="text-sm brand-name" />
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
          <button type="button" className="icon-btn" aria-pressed={hidden} aria-label="Esconder valores" onClick={toggleValues}>
            {hidden ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
          </button>
          <Link href="/configuracoes" className="icon-btn" aria-label="Configurações">
            <Settings size={16} aria-hidden />
          </Link>
        </div>
      </header>

      <nav className="app-sidebar" aria-label="Menu principal">
        <div className="sidebar-brand">
          <LogoMark size={32} />
          <LogoName />
        </div>
        {items.map(({ href: path, label, icon: Icon }) => (
          <Link key={path} href={href(path)} className="sidebar-link" aria-current={router.pathname === path ? 'page' : undefined}>
            <Icon size={18} aria-hidden />
            <span>{label}</span>
          </Link>
        ))}
        <Link href="/configuracoes" className="sidebar-link mt-auto" aria-current={router.pathname === '/configuracoes' ? 'page' : undefined}>
          <Settings size={18} aria-hidden />
          <span>Configurações</span>
        </Link>
      </nav>

      <main id="conteudo" className="app-main">
        {recovered && (
          <div className="app-banner app-banner-warning" role="status">
            <span>A última gravação estava com defeito, então abrimos a anterior. Confira se o último lançamento está aqui.</span>
          </div>
        )}
        {updateReady && (
          <div className="app-banner" role="status">
            <span>Há uma versão nova do MAXFinance pronta.</span>
            <button type="button" className="chip" onClick={applyUpdate}>Atualizar</button>
          </div>
        )}
        {children}
      </main>

      <nav className="mobile-nav" aria-label="Menu principal">
        <div className="flex items-center justify-around px-1">
          {items.map(({ href: path, label, icon: Icon }) => (
            <Link key={path} href={href(path)} className="mobile-nav-link" aria-current={router.pathname === path ? 'page' : undefined}>
              <Icon size={18} aria-hidden />
              <span>{label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </div>
  )
}
