import Link from 'next/link'
import { useRouter } from 'next/router'
import { Fragment, type ReactNode } from 'react'
import { ArrowLeftRight, Bell, CalendarCheck, Eye, EyeOff, Landmark, LayoutDashboard, PieChart, Route, Settings } from 'lucide-react'
import { LogoMark, LogoName } from '@/components/brand/Logo'
import { dueHref } from '@/components/home/logic'
import MonthSelector from '@/components/MonthSelector'
import { plural } from '@/components/plans/logic'
import { useMonthHref } from '@/hooks/useSelectedMonth'
import { monthKey } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { applyUpdate, usePwa } from '@/lib/pwa'
import { useGeneratedMonths, useOverdueDues, useSettings, useToday, useUpdateSettings } from '@/lib/queries'
import { useReminderSync } from '@/lib/reminders'
import { useUI } from '@/lib/store'
import { getVault, useVaultState } from '@/lib/vault/client'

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
  const { recovered, unsavedCode } = useVaultState()
  useReminderSync()
  // Quando o mês vira com o app aberto, a página começa de novo: o mês escolhido por padrão é o atual.
  const month = monthKey(useToday())
  // Em qualquer tela, gera as contas do mês e as dos meses em que o app não foi aberto.
  useGeneratedMonths(month)
  const overdue = useOverdueDues().data ?? []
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
        {monthSelector && <MonthSelector key={month} />}
        <div className="flex items-center gap-2">
          {overdue.length > 0 && (
            <Link href={dueHref(overdue[0].kind)} className="pending-chip" aria-label={plural(overdue.length, 'conta atrasada', 'contas atrasadas')}>
              <Bell size={12} aria-hidden />
              <span aria-hidden>{overdue.length}</span>
              <span className="pending-chip-text" aria-hidden>atrasada{overdue.length > 1 ? 's' : ''}</span>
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
            <button type="button" className="chip" onClick={() => getVault().dismissRecovered()}>Já conferi</button>
          </div>
        )}
        {unsavedCode && router.pathname !== '/configuracoes' && (
          <div className="app-banner app-banner-warning" role="status">
            <span>Falta guardar seu código de recuperação. Sem ele, quem esquece o PIN perde os dados.</span>
            <Link href="/configuracoes#seguranca" className="chip">Resolver</Link>
          </div>
        )}
        {updateReady && (
          <div className="app-banner" role="status">
            <span>Há uma versão nova do MAXFinance pronta.</span>
            <button type="button" className="chip" onClick={applyUpdate}>Atualizar</button>
          </div>
        )}
        <Fragment key={month}>{children}</Fragment>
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
