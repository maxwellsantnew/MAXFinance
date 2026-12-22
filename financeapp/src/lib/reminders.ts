/**
 * Lembretes de contas a vencer.
 *
 * Só o app de celular consegue avisar com ele fechado: o próprio sistema guarda
 * os avisos agendados. No navegador isso exigiria um servidor, então lá os
 * avisos aparecem apenas dentro do app.
 *
 * O texto nunca leva valor nem nome de conta: a notificação aparece na tela
 * bloqueada e fica guardada fora do cofre.
 */
import { useEffect } from 'react'
import { fromZonedTime } from 'date-fns-tz'
import { addDays, APP_TIME_ZONE, daysBetween, formatDayMonth, todayLocal, type ISODate } from './dates'
import { upcomingDues, type Due } from './engine/planning'
import type { Settings, VaultData } from './engine/schema'
import { isNativeApp } from './native'
import { getVault, useVaultState } from './vault/client'

export interface PlannedReminder {
  id: number
  at: Date
  title: string
  body: string
}

/** O iPhone guarda no máximo 64 avisos agendados por app. */
export const MAX_REMINDERS = 60
/** Até onde olhar: cobre quem fica semanas sem abrir o app. */
const HORIZON_DAYS = 60
const CHANNEL = 'contas-a-pagar'

const instantOf = (day: ISODate, hour: number) => fromZonedTime(`${day}T${String(hour).padStart(2, '0')}:00:00`, APP_TIME_ZONE)

function bodyFor(day: ISODate, dues: ISODate[]): string {
  const count = `Você tem ${dues.length} ${dues.length === 1 ? 'conta' : 'contas'} para pagar`
  const last = dues[dues.length - 1]
  if (dues[0] !== last) return `${count} até ${formatDayMonth(last)}.`
  const left = daysBetween(day, last)
  return `${count} ${left === 0 ? 'hoje' : left === 1 ? 'amanhã' : `em ${left} dias`}.`
}

/**
 * Um aviso por dia, juntando tudo que vence naquela antecedência. Se a hora certa
 * já passou, usa a próxima que ainda chega antes do fim do dia do vencimento.
 */
export function planReminders(dues: Due[], settings: Settings['reminders'], now: Date): PlannedReminder[] {
  if (!settings.enabled) return []
  const today = todayLocal(now)
  const earliest = instantOf(today, settings.hour) > now ? today : addDays(today, 1)
  const byDay = new Map<ISODate, ISODate[]>()
  for (const due of dues) {
    if (due.due_on === null || due.amount_cents <= 0 || !['bill', 'invoice', 'debt'].includes(due.kind)) continue
    const wanted = addDays(due.due_on, -settings.days_before)
    const day = wanted > earliest ? wanted : earliest
    if (day > due.due_on) continue
    byDay.set(day, [...(byDay.get(day) ?? []), due.due_on])
  }
  return [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, MAX_REMINDERS)
    .map(([day, dates]) => ({
      id: Number(day.replace(/-/g, '')), at: instantOf(day, settings.hour), title: 'MAXFinance', body: bodyFor(day, dates.sort()),
    }))
}

// Só no app de celular ------------------------------------------------------------------
const plugin = () => import('@capacitor/local-notifications').then((m) => m.LocalNotifications)

/** Esta instalação consegue avisar com o app fechado? */
export const canSchedule = isNativeApp

/** `true` quando o sistema deixa o app avisar. Com `ask`, mostra o pedido do sistema. */
export async function remindersAllowed(ask = false): Promise<boolean> {
  if (!canSchedule()) return false
  try {
    const notifications = await plugin()
    const { display } = ask ? await notifications.requestPermissions() : await notifications.checkPermissions()
    return display === 'granted'
  } catch {
    return false
  }
}

let synced: string | null = null

/** Troca os avisos agendados pelos do plano. */
async function applyReminders(plan: PlannedReminder[]) {
  const key = JSON.stringify(plan)
  if (key === synced) return
  const notifications = await plugin()
  const { notifications: old } = await notifications.getPending()
  if (old.length > 0) await notifications.cancel({ notifications: old.map(({ id }) => ({ id })) })
  if (plan.length > 0 && (await remindersAllowed())) {
    // `visibility: 0`: na tela bloqueada o Android mostra só que há um aviso.
    await notifications.createChannel({ id: CHANNEL, name: 'Contas a pagar', importance: 3, visibility: 0 }).catch(() => {})
    await notifications.schedule({
      notifications: plan.map((r) => ({
        id: r.id, title: r.title, body: r.body, channelId: CHANNEL,
        schedule: { at: r.at, allowWhileIdle: true },
        // Sem isto o Android abriria a tela de "Alarmes" do sistema. Alguns minutos de diferença não importam aqui.
        isExactNotification: false,
      })),
    })
    synced = key
  } else {
    synced = plan.length === 0 ? key : null
  }
}

export async function syncReminders(data: VaultData, now: Date = new Date()): Promise<void> {
  if (!canSchedule()) return
  const { reminders } = data.settings
  const dues = reminders.enabled ? upcomingDues(data, todayLocal(now), HORIZON_DAYS) : []
  await applyReminders(planReminders(dues, reminders, now))
}

/** Tira todos os avisos agendados (ao apagar os dados do app). */
export async function clearReminders(): Promise<void> {
  if (canSchedule()) await applyReminders([])
}

const isEmpty = () => {
  try {
    return getVault().getState().status === 'empty'
  } catch {
    return false
  }
}

/** Mantém os avisos agendados iguais aos dados. Ligar uma vez, na moldura das páginas. */
export function useReminderSync() {
  const { data } = useVaultState()
  useEffect(() => {
    if (!data || !canSchedule()) return
    const timer = setTimeout(() => { syncReminders(data).catch(() => {}) }, 2000)
    return () => clearTimeout(timer)
  }, [data])
  // Bloquear mantém os avisos. Apagar tudo desmonta a moldura e precisa limpar.
  useEffect(() => () => { if (canSchedule() && isEmpty()) clearReminders().catch(() => {}) }, [])
}
