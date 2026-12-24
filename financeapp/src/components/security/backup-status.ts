/** Situação da cópia de segurança: existe? foi conferida? ainda está em dia? */
import { formatInTimeZone } from 'date-fns-tz'
import { APP_TIME_ZONE } from '@/lib/dates'
import type { VaultData } from '@/lib/engine/schema'

const DAY = 86_400_000

export type BackupState = 'none' | 'unverified' | 'verified' | 'old'

export interface BackupInfo {
  state: BackupState
  /** Dias inteiros desde a última cópia. */
  days: number
  /** Passou do prazo escolhido nas configurações. */
  expired: boolean
  /** Lançamentos e cadastros feitos depois da cópia. */
  added: number
}

export function backupInfo(data: VaultData, now: Date = new Date()): BackupInfo {
  const { backup } = data
  if (!backup) return { state: 'none', days: 0, expired: false, added: 0 }
  const made = Date.parse(backup.created_at)
  const tables = [data.accounts, data.credit_cards, data.transactions, data.recurring_bills, data.recurring_incomes, data.debts, data.goals, data.goal_entries]
  const added = tables.reduce((n, rows) => n + rows.filter((r) => Date.parse(r.created_at) > made).length, 0)
  const days = Math.max(0, Math.floor((now.getTime() - made) / DAY))
  const limit = data.settings.backup_reminder_days
  const expired = limit > 0 && days > limit
  const state = expired ? 'old' : !backup.verified_at ? 'unverified' : added > 0 ? 'old' : 'verified'
  return { state, days, expired, added }
}

/** O que lembrar na tela inicial, ou `null`. Um lançamento novo sozinho não vira cobrança. */
export function backupReminder(data: VaultData, now: Date = new Date()): 'none' | 'unverified' | 'old' | null {
  if (data.settings.backup_reminder_days === 0) return null
  const info = backupInfo(data, now)
  if (info.state === 'none') {
    // Quem acabou de começar ainda não tem o que perder.
    const age = now.getTime() - Date.parse(data.created_at)
    return data.transactions.length >= 5 || age > 3 * DAY ? 'none' : null
  }
  if (info.expired) return 'old'
  return info.state === 'unverified' && info.days >= 1 ? 'unverified' : null
}

/** "22/12 às 10:30"; mostra o ano quando não é o atual. */
export function formatMoment(timestamp: string, now: Date = new Date()): string {
  const at = new Date(timestamp)
  if (Number.isNaN(at.getTime())) return 'data desconhecida'
  const year = (d: Date) => formatInTimeZone(d, APP_TIME_ZONE, 'yyyy')
  return formatInTimeZone(at, APP_TIME_ZONE, year(at) === year(now) ? "dd/MM 'às' HH:mm" : "dd/MM/yyyy 'às' HH:mm")
}

export const plural = (n: number, one: string, many: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`
