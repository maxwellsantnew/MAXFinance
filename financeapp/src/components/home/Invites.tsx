import Link from 'next/link'
import { ChevronRight, Gauge, Target, type LucideIcon } from 'lucide-react'
import type { HomeBlockId } from '@/lib/engine/schema'
import { currentMonthKey } from '@/lib/dates'
import { useGoals, useLimits } from '@/lib/queries'

/** Blocos ligados mas ainda sem dados viram um convite de uma linha, no fim da tela. */
export default function Invites({ blocks }: { blocks: HomeBlockId[] }) {
  const goals = useGoals().data ?? []
  const limits = useLimits(currentMonthKey()).data ?? []
  const items: Array<{ icon: LucideIcon; text: string; href: string }> = []
  if (blocks.includes('metas') && goals.every((g) => g.archived)) items.push({ icon: Target, text: 'Criar uma meta e guardar aos poucos', href: '/planos#metas' })
  if (blocks.includes('limites') && limits.length === 0) items.push({ icon: Gauge, text: 'Definir um limite para uma categoria', href: '/planos#limites' })
  if (items.length === 0) return null
  return (
    <nav className="glass rounded-2xl invites" aria-label="Sugestões">
      {items.map(({ icon: Icon, text, href }) => (
        <Link key={href} href={href}><Icon size={18} aria-hidden /><span>{text}</span><ChevronRight size={16} aria-hidden /></Link>
      ))}
    </nav>
  )
}
