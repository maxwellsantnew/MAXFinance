import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, ArrowUpDown, CalendarClock, PieChart, Check, CreditCard, Gauge, Landmark, Lightbulb, RotateCcw, Route, Scale, Target, Wallet,
  type LucideIcon,
} from 'lucide-react'
import { homeBlocks } from '@/components/home/logic'
import { HOME_BLOCKS, type HomeBlockId, type Settings } from '@/lib/engine/schema'
import { useUI } from '@/lib/store'
import Switch from './Switch'
import { useSaveSettings } from './useSaveSettings'

const BLOCKS: Record<HomeBlockId, { name: string; text: string; icon: LucideIcon }> = {
  livre: { name: 'Livre até o salário', text: 'Quanto dá para gastar sem faltar para as contas', icon: Wallet },
  resumo: { name: 'Resumo do mês', text: 'Quanto entrou e quanto saiu', icon: Scale },
  saldos: { name: 'Suas contas', text: 'Quanto tem em cada banco', icon: Landmark },
  pendentes: { name: 'Contas a pagar', text: 'O que vence nos próximos dias', icon: CalendarClock },
  cartoes: { name: 'Cartões de crédito', text: 'Fatura aberta e limite livre', icon: CreditCard },
  liberdade: { name: 'Linha da liberdade', text: 'Quando cada parcela e dívida acaba', icon: Route },
  metas: { name: 'Metas', text: 'Quanto falta para cada objetivo', icon: Target },
  limites: { name: 'Limites do mês', text: 'Quanto já usou do limite de cada categoria', icon: Gauge },
  categorias: { name: 'Para onde foi o dinheiro', text: 'Gastos do mês por categoria', icon: PieChart },
  mensagem: { name: 'O que vale saber', text: 'Avisos curtos sobre o seu mês', icon: Lightbulb },
}

const inSimple = (id: HomeBlockId) => homeBlocks({ home: [{ id, visible: true }], mode: 'simples' }, true).length > 0

/** Escolha dos blocos do Início: mostrar, esconder e mudar a ordem. */
export default function HomeBlocks({ settings }: { settings: Settings }) {
  const save = useSaveSettings()
  const toast = useUI((s) => s.toast)
  const [sorting, setSorting] = useState(false)
  const [spoken, setSpoken] = useState('')
  const list = useRef<HTMLUListElement>(null)
  const refocus = useRef<{ id: HomeBlockId; up: boolean } | null>(null)
  const { home, mode } = settings
  const changed = home.some((b, i) => !b.visible || b.id !== HOME_BLOCKS[i])

  // Ao trocar de lugar na página, o botão perde o foco: devolve para seguir pelo teclado.
  useEffect(() => {
    const last = refocus.current
    refocus.current = null
    if (!last) return
    const buttons = list.current?.querySelectorAll<HTMLButtonElement>(`[data-block="${last.id}"] button`)
    const wanted = buttons?.[last.up ? 0 : 1]
    ;(wanted?.disabled ? buttons?.[last.up ? 1 : 0] : wanted)?.focus()
  }, [home])

  const move = async (index: number, up: boolean) => {
    const to = index + (up ? -1 : 1)
    const next = [...home]
    ;[next[index], next[to]] = [next[to], next[index]]
    refocus.current = { id: home[index].id, up }
    if (await save({ home: next })) setSpoken(`${BLOCKS[home[index].id].name}: posição ${to + 1} de ${home.length}`)
  }
  const toggle = (id: HomeBlockId, visible: boolean) => save({ home: home.map((b) => (b.id === id ? { ...b, visible } : b)) })
  const reset = async () => {
    if (await save({ home: HOME_BLOCKS.map((id) => ({ id, visible: true })) })) toast('Tela inicial de volta ao padrão.')
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h3 className="set-label" style={{ margin: 0 }}>Blocos do Início</h3>
        <button type="button" className="link-btn" aria-pressed={sorting} onClick={() => setSorting((v) => !v)}>
          {sorting ? <Check size={16} aria-hidden /> : <ArrowUpDown size={16} aria-hidden />} {sorting ? 'Pronto' : 'Mudar a ordem'}
        </button>
      </div>
      <ul ref={list} className="set-rows">
        {home.map(({ id, visible }, i) => {
          const { name, text, icon: Icon } = BLOCKS[id]
          const outside = mode === 'simples' && !inSimple(id)
          return (
            <li key={id} data-block={id} className="set-row">
              {sorting ? (
                <>
                  <span className="set-order" aria-hidden>{i + 1}</span>
                  <span className={`flex-1 min-w-0 text-sm font-medium ${visible && !outside ? '' : 'text-muted'}`}>
                    {name}{!visible && <span className="block text-xs font-normal">Escondido</span>}
                  </span>
                  <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, true)} aria-label={`Subir ${name}`}><ArrowUp size={18} aria-hidden /></button>
                  <button type="button" className="icon-btn" disabled={i === home.length - 1} onClick={() => move(i, false)} aria-label={`Descer ${name}`}><ArrowDown size={18} aria-hidden /></button>
                </>
              ) : (
                <Switch checked={visible && !outside} disabled={outside} onChange={(on) => toggle(id, on)}>
                  <span className="flex items-center gap-3">
                    <Icon size={20} aria-hidden className="flex-shrink-0 text-accent" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{name}</span>
                      <span className="block text-xs text-muted">{outside ? 'Só no modo Completo' : text}</span>
                    </span>
                  </span>
                </Switch>
              )}
            </li>
          )
        })}
      </ul>
      <p className="sr-only" role="status">{spoken}</p>
      {changed && <button type="button" className="link-btn mt-1" onClick={reset}><RotateCcw size={16} aria-hidden /> Voltar ao padrão</button>}
    </div>
  )
}
