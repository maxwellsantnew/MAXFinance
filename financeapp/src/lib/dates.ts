/**
 * Datas de negócio do app.
 *
 * - Um lançamento tem uma DATA LOCAL ("2026-10-31"), sem hora e sem fuso.
 * - "Hoje" e "mês atual" são sempre calculados no fuso de São Paulo, não no
 *   fuso do aparelho nem em UTC.
 * - PROIBIDO usar `new Date().toISOString().slice(...)` para datas de negócio:
 *   toISOString() é UTC, então 31/10 às 22:30 em São Paulo vira "2026-11-01".
 *   (Há uma regra de ESLint que bloqueia esse padrão.)
 */
import { formatInTimeZone } from 'date-fns-tz'

export const APP_TIME_ZONE = 'America/Sao_Paulo'

/** "AAAA-MM-DD" */
export type ISODate = string
/** "AAAA-MM" */
export type MonthKey = string

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTH_KEY_RE = /^(\d{4})-(0[1-9]|1[0-2])$/

const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]
const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

const pad = (n: number, size = 2) => String(n).padStart(size, '0')

/** Data de hoje em São Paulo, independentemente do fuso do aparelho. */
export function todayLocal(now: Date = new Date()): ISODate {
  return formatInTimeZone(now, APP_TIME_ZONE, 'yyyy-MM-dd')
}

/**
 * Mês ("AAAA-MM") de uma data. Para um `Date` (instante), usa o fuso de São Paulo;
 * para uma data local ("AAAA-MM-DD"), só recorta o mês.
 */
export function monthKey(date: Date | ISODate): MonthKey {
  if (typeof date === 'string') {
    if (!isValidISODate(date)) throw new RangeError(`Data inválida: ${date}`)
    return date.slice(0, 7)
  }
  return formatInTimeZone(date, APP_TIME_ZONE, 'yyyy-MM')
}

export function currentMonthKey(now: Date = new Date()): MonthKey {
  return monthKey(now)
}

export function isValidMonthKey(value: unknown): value is MonthKey {
  return typeof value === 'string' && MONTH_KEY_RE.test(value)
}

export function isValidISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string') return false
  const m = ISO_DATE_RE.exec(value)
  if (!m) return false
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1) return false
  return day <= daysInMonth(`${m[1]}-${m[2]}`) && year >= 1900 && year <= 2999
}

function parseMonth(key: MonthKey): [number, number] {
  if (!isValidMonthKey(key)) throw new RangeError(`Mês inválido: ${key}`)
  return [Number(key.slice(0, 4)), Number(key.slice(5, 7))]
}

/** Soma (ou subtrai) meses: addMonths("2026-12", 1) -> "2027-01". */
export function addMonths(key: MonthKey, n: number): MonthKey {
  const [year, month] = parseMonth(key)
  const index = year * 12 + (month - 1) + Math.trunc(n)
  return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1)}`
}

/** Diferença em meses: monthDiff("2026-01", "2026-03") -> 2. */
export function monthDiff(from: MonthKey, to: MonthKey): number {
  const [y1, m1] = parseMonth(from)
  const [y2, m2] = parseMonth(to)
  return (y2 - y1) * 12 + (m2 - m1)
}

export function daysInMonth(key: MonthKey): number {
  const [year, month] = parseMonth(key)
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function monthStart(key: MonthKey): ISODate {
  parseMonth(key)
  return `${key}-01`
}

export function monthEnd(key: MonthKey): ISODate {
  return `${key}-${pad(daysInMonth(key))}`
}

/** Dia do mês ajustado: dia 31 em fevereiro vira o último dia de fevereiro. */
export function dateInMonth(key: MonthKey, day: number): ISODate {
  const clamped = Math.min(Math.max(1, Math.trunc(day)), daysInMonth(key))
  return `${key}-${pad(clamped)}`
}

function toUTC(date: ISODate): Date {
  if (!isValidISODate(date)) throw new RangeError(`Data inválida: ${date}`)
  return new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))))
}

function fromUTC(d: Date): ISODate {
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

export function addDays(date: ISODate, n: number): ISODate {
  const d = toUTC(date)
  d.setUTCDate(d.getUTCDate() + Math.trunc(n))
  return fromUTC(d)
}

/** Dias entre duas datas locais (b - a). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(b).getTime() - toUTC(a).getTime()) / 86_400_000)
}

export function dayOfMonth(date: ISODate): number {
  return toUTC(date).getUTCDate()
}

/** "2026-10-31" -> "31/10/2026" */
export function formatDateBR(date: ISODate): string {
  if (!isValidISODate(date)) return ''
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`
}

/** "2026-10-31" -> "31/10" */
export function formatDayMonth(date: ISODate): string {
  if (!isValidISODate(date)) return ''
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`
}

/** "2026-11" -> "Novembro 2026" (ou "novembro de 2026" com `long`). */
export function monthLabel(key: MonthKey, style: 'title' | 'long' | 'short' = 'title'): string {
  const [year, month] = parseMonth(key)
  const name = MONTH_NAMES[month - 1]
  if (style === 'short') return MONTH_SHORT[month - 1]
  if (style === 'long') return `${name} de ${year}`
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`
}

/** "2026-11-22" -> "domingo, 22 de novembro" */
export function formatLongDate(date: ISODate): string {
  const d = toUTC(date)
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} de ${MONTH_NAMES[d.getUTCMonth()]}`
}

/** Hora local de São Paulo, "HH:mm". */
export function timeLocal(now: Date = new Date()): string {
  return formatInTimeZone(now, APP_TIME_ZONE, 'HH:mm')
}
