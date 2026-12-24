import Link from 'next/link'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { LayoutDashboard, Plus } from 'lucide-react'
import { useSelectedMonth } from '@/hooks/useSelectedMonth'
import { monthKey, monthLabel, type MonthKey } from '@/lib/dates'
import type { HomeBlockId } from '@/lib/engine/schema'
import { useAccounts, useDisplayName, useSettings, useToday } from '@/lib/queries'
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
  const today = useToday()
  const wide = useWide()
  const settings = useSettings().data
  const accounts = useAccounts().data
  const name = useDisplayName().data?.trim().split(' ')[0]
  const newOpen = useUI((s) => s.newTransactionOpen)
  const setNewOpen = useUI((s) => s.setNewTransactionOpen)
  const closeNew = useCallback(() => setNewOpen(false), [setNewOpen])
  if (!settings || !accounts) return null

  const current = month === monthKey(today)
  const simple = settings.mode === 'simples'
  const blocks = homeBlocks(settings, current)
  // No computador, o cartão principal ocupa a largura toda quando é o primeiro.
  const hero = wide && blocks[0] === 'livre' ? blocks[0] : null
  const rest = hero ? blocks.slice(1) : blocks
  const block = (id: HomeBlockId) => <div key={id} className="home-block">{renderBlock(id, month, simple)}</div>

  return (
    <div className={`page home ${simple ? 'home-simple' : ''}`}>
      <header>
        <p className="home-date">{todayText(today)}</p>
        <h1>{current ? `Olá${name ? `, ${name}` : ''}` : monthLabel(month)}</h1>
        {!current && <p className="home-date">{month < monthKey(today) ? 'Você está vendo um mês que já passou.' : 'Você está vendo o que já está previsto.'}</p>}
      </header>
      <BackupReminder />

      {accounts.length === 0 ? <FirstSteps /> : (
        <>
          {blocks.length === 0 && (
            <div className="empty">
              <LayoutDashboard size={32} aria-hidden />
              <p className="font-semibold">{current ? 'Os blocos do Início estão escondidos' : 'Nada para mostrar neste mês'}</p>
              <p className="text-sm text-muted">{current ? 'Escolha o que você quer ver aqui.' : 'Os blocos que você escolheu falam só do mês atual.'}</p>
              <Link href="/configuracoes#inicio" className="btn-ghost btn-link mt-2">Escolher os blocos</Link>
            </div>
          )}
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
