import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { useSelectedMonth } from '@/hooks/useSelectedMonth'
import { currentMonthKey, monthLabel, todayLocal, type MonthKey } from '@/lib/dates'
import type { HomeBlockId } from '@/lib/engine/schema'
import { useAccounts, useDisplayName, useSettings } from '@/lib/queries'
import { useUI } from '@/lib/store'
import FirstSteps from './home/FirstSteps'
import FreeBlock from './home/FreeBlock'
import Invites from './home/Invites'
import { homeBlocks, todayText, twoColumns } from './home/logic'
import { BalancesBlock, CardsBlock, CategoriesBlock, SummaryBlock } from './home/MoneyBlocks'
import { DuesBlock, FreedomBlock, GoalsBlock, InsightsBlock, LimitsBlock } from './home/PlanBlocks'
import BackupReminder from './security/BackupReminder'
import TransactionForm from './transactions/TransactionForm'

const WIDE = '(min-width: 1024px)'

function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(WIDE).matches)
  useEffect(() => {
    const query = window.matchMedia(WIDE)
    const update = () => setWide(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return wide
}

function renderBlock(id: HomeBlockId, month: MonthKey, simple: boolean): ReactNode {
  switch (id) {
    case 'livre': return <FreeBlock simple={simple} />
    case 'resumo': return <SummaryBlock month={month} />
    case 'saldos': return <BalancesBlock month={month} simple={simple} />
    case 'pendentes': return <DuesBlock month={month} simple={simple} />
    case 'cartoes': return <CardsBlock />
    case 'liberdade': return <FreedomBlock />
    case 'metas': return <GoalsBlock />
    case 'limites': return <LimitsBlock month={month} />
    case 'categorias': return <CategoriesBlock month={month} />
    case 'mensagem': return <InsightsBlock month={month} simple={simple} />
  }
}

export default function Dashboard() {
  const [month] = useSelectedMonth()
  const wide = useWide()
  const settings = useSettings().data
  const accounts = useAccounts().data
  const name = useDisplayName().data?.trim().split(' ')[0]
  const newOpen = useUI((s) => s.newTransactionOpen)
  const setNewOpen = useUI((s) => s.setNewTransactionOpen)
  const closeNew = useCallback(() => setNewOpen(false), [setNewOpen])
  if (!settings || !accounts) return null

  const current = month === currentMonthKey()
  const simple = settings.mode === 'simples'
  const blocks = homeBlocks(settings, current)
  // No computador, o cartão principal ocupa a largura toda quando é o primeiro.
  const hero = wide && blocks[0] === 'livre' ? blocks[0] : null
  const rest = hero ? blocks.slice(1) : blocks
  const block = (id: HomeBlockId) => <div key={id} className="home-block">{renderBlock(id, month, simple)}</div>

  return (
    <div className={`page home ${simple ? 'home-simple' : ''}`}>
      <header>
        <p className="home-date">{todayText(todayLocal())}</p>
        <h1>{current ? `Olá${name ? `, ${name}` : ''}` : monthLabel(month)}</h1>
        {!current && <p className="home-date">{month < currentMonthKey() ? 'Você está vendo um mês que já passou.' : 'Você está vendo o que já está previsto.'}</p>}
      </header>
      <BackupReminder />

      {accounts.length === 0 ? <FirstSteps /> : (
        <>
          {hero && block(hero)}
          {wide && !simple ? (
            <div className="home-columns">
              {twoColumns(rest).map((column, i) => <div key={i}>{column.map(block)}</div>)}
            </div>
          ) : (
            <div className="home-stack">{rest.map(block)}</div>
          )}
          {current && !simple && <Invites blocks={blocks} />}
          <button type="button" className="fab" onClick={() => setNewOpen(true)} aria-label="Novo lançamento">
            <Plus size={22} aria-hidden />
          </button>
        </>
      )}
      <TransactionForm open={newOpen} onClose={closeNew} month={month} />
    </div>
  )
}
