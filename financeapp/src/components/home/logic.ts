/** Regras de tela do Início. Tudo puro, para poder testar. */
import { formatLongDate, type ISODate } from '@/lib/dates'
import type { HomeBlockId, Settings } from '@/lib/engine/schema'
import type { Due } from '@/lib/engine/planning'
import type { FreeUntilPayday } from '@/lib/queries'
import { capitalize, friendlyDate } from '@/components/plans/logic'

/** "Segunda-feira, 21 de dezembro": só a primeira letra maiúscula. */
export const todayText = (date: ISODate) => capitalize(formatLongDate(date))

const SIMPLE: readonly HomeBlockId[] = ['livre', 'pendentes', 'saldos', 'mensagem']
/** Falam do dia de hoje: não fazem sentido olhando outro mês. */
const ONLY_NOW: readonly HomeBlockId[] = ['livre', 'liberdade', 'cartoes', 'metas']

/** Blocos da tela, na ordem escolhida pela pessoa. */
export function homeBlocks(settings: Pick<Settings, 'home' | 'mode'>, isCurrentMonth: boolean): HomeBlockId[] {
  return settings.home
    .filter((b) => b.visible)
    .map((b) => b.id)
    .filter((id) => settings.mode !== 'simples' || SIMPLE.includes(id))
    .filter((id) => isCurrentMonth || !ONLY_NOW.includes(id))
}

/** Onde se resolve cada tipo de conta a pagar. */
export function dueHref(kind: Due['kind']): string {
  return kind === 'invoice' ? '/bancos#cartoes' : kind === 'debt' ? '/planos#dividas' : '/contas'
}

/** Altura aproximada de cada bloco, só para equilibrar as colunas do computador. */
const HEIGHT: Record<HomeBlockId, number> = {
  livre: 30, resumo: 29, saldos: 23, pendentes: 49, cartoes: 19, liberdade: 15, metas: 14, limites: 22, categorias: 40, mensagem: 19,
}

/** Duas colunas no computador: cada bloco vai para a mais curta, o que mantém a prioridade no topo. */
export function twoColumns(blocks: HomeBlockId[]): [HomeBlockId[], HomeBlockId[]] {
  const columns: [HomeBlockId[], HomeBlockId[]] = [[], []]
  const height = [0, 0]
  for (const id of blocks) {
    const side = height[1] < height[0] ? 1 : 0
    columns[side].push(id)
    height[side] += HEIGHT[id]
  }
  return columns
}

export interface FreeText {
  title: string
  /** Número grande do cartão. */
  cents: number
  tone: 'ok' | 'tight' | 'short'
  /** "até terça, 5 de janeiro", "até o fim do mês" ou "até amanhã". */
  until: string
}

export function freeText(free: FreeUntilPayday): FreeText {
  const until = free.payday_assumed ? 'até o fim do mês' : free.days === 1 ? 'até amanhã' : `até ${friendlyDate(free.payday)}`
  const goal = free.payday_assumed ? 'até o fim do mês' : 'até o salário'
  if (free.status === 'short') return { title: `Vai faltar ${goal}`, cents: free.short_by_cents, tone: 'short', until }
  // Apertado: a folga já não cabe inteira, então o número é tudo que sobra.
  return { title: `Livre ${goal}`, cents: free.status === 'tight' ? free.range.high : free.range.low, tone: free.status, until }
}

/** Partes da barra: em porcentagem do dinheiro nas contas ou, quando falta, dos compromissos. */
export function freeParts(free: FreeUntilPayday): { committed: number; margin: number; free: number; missing: number } {
  const have = Math.max(0, free.spendable_cents)
  const missing = Math.max(0, -free.max_cents)
  const total = have + missing || 1
  const left = Math.max(0, free.max_cents)
  const margin = Math.min(free.margin_cents, left)
  const percent = (cents: number) => (cents / total) * 100
  return { committed: percent(Math.min(have, free.commitments_cents)), margin: percent(margin), free: percent(left - margin), missing: percent(missing) }
}
