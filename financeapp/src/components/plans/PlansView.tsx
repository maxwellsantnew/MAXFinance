import Router, { useRouter } from 'next/router'
import { useRef, useSyncExternalStore, type KeyboardEvent } from 'react'
import { Gauge, HandCoins, Layers, Route, ShoppingBag, Target, type LucideIcon } from 'lucide-react'
import CanBuy from './CanBuy'
import Debts from './Debts'
import FreedomTimeline from './FreedomTimeline'
import Goals from './Goals'
import Installments from './Installments'
import Limits from './Limits'
import { PLAN_TABS, tabFromPath, type PlanTab } from './logic'

const TABS: Record<PlanTab, { label: string; icon: LucideIcon; view: () => JSX.Element }> = {
  comprar: { label: 'Posso comprar?', icon: ShoppingBag, view: CanBuy },
  liberdade: { label: 'Liberdade', icon: Route, view: FreedomTimeline },
  dividas: { label: 'Dívidas', icon: HandCoins, view: Debts },
  metas: { label: 'Metas', icon: Target, view: Goals },
  limites: { label: 'Limites', icon: Gauge, view: Limits },
  parceladas: { label: 'Parceladas', icon: Layers, view: Installments },
}

/** O roteador do Next não avisa quando só o "#" muda pela barra de endereço ou por um link comum. */
function subscribe(update: () => void) {
  window.addEventListener('hashchange', update)
  Router.events.on('hashChangeComplete', update)
  Router.events.on('routeChangeComplete', update)
  return () => {
    window.removeEventListener('hashchange', update)
    Router.events.off('hashChangeComplete', update)
    Router.events.off('routeChangeComplete', update)
  }
}
const readHash = () => window.location.hash
const noHash = () => ''

/** Tela de Planos. A aba aberta fica no endereço (/planos#dividas), para dar link direto. */
export default function PlansView() {
  const router = useRouter()
  const active = tabFromPath(useSyncExternalStore(subscribe, readHash, noHash))
  const tabs = useRef<Partial<Record<PlanTab, HTMLButtonElement | null>>>({})
  const View = TABS[active].view

  const open = (tab: PlanTab) => {
    void router.replace(`${router.asPath.split('#')[0]}#${tab}`, undefined, { shallow: true, scroll: false })
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const at = PLAN_TABS.indexOf(active)
    const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: PLAN_TABS.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    const tab = PLAN_TABS[(next + PLAN_TABS.length) % PLAN_TABS.length]
    open(tab)
    tabs.current[tab]?.focus()
  }

  return (
    <div className="page plans">
      <h1>Planos</h1>
      <div className="plan-tabs" role="tablist" aria-label="Planos" onKeyDown={onKeyDown}>
        {PLAN_TABS.map((tab) => {
          const { label, icon: Icon } = TABS[tab]
          return (
            <button key={tab} ref={(el) => { tabs.current[tab] = el }} type="button" role="tab" id={`aba-${tab}`} aria-selected={tab === active}
              aria-controls="painel-planos" tabIndex={tab === active ? 0 : -1} onClick={() => open(tab)}>
              <Icon size={18} aria-hidden /><span>{label}</span>
            </button>
          )
        })}
      </div>
      <div key={active} id="painel-planos" role="tabpanel" aria-labelledby={`aba-${active}`} className="plan-panel animate-fade-in">
        <View />
      </div>
    </div>
  )
}
