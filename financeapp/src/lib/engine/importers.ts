/**
 * Entrada de dados por arquivo: extrato do banco (OFX e CSV) e o "Baixar meus
 * dados" da versão antiga do app. Tudo é lido no próprio aparelho.
 */
import { AppError } from '../errors'
import {
  addMonths, dateInMonth, dayOfMonth, daysBetween, isValidISODate, monthDiff, monthKey, todayLocal, type ISODate, type MonthKey,
} from '../dates'
import { MAX_AMOUNT_CENTS } from '../money'
import { invoiceMonthFor, type CardCycle } from '../invoice'
import { pushTransaction } from './ledger'
import { emptyData, validateImported, type VaultData } from './schema'
import type { Category } from '../categories'

export interface StatementRow {
  key: string
  /** Marca que as versões antigas gravavam, sem o número da parcela. Só vem quando é diferente. */
  old_key?: string
  occurred_on: ISODate
  /** Positivo = entrou, negativo = saiu. */
  amount_cents: number
  description: string
  installment: { number: number; total: number } | null
  /** Só em cartão, depois de `placeOnCard`. */
  invoice_month?: MonthKey
  /** Data da compra, quando a parcela foi levada para o mês em que é cobrada. */
  bought_on?: ISODate
}

export interface UnreadLine {
  line: number
  text: string
  reason: string
}

/** O sinal que separa os centavos. */
export type Decimal = ',' | '.'

export interface StatementFile {
  rows: StatementRow[]
  /** O que ficou de fora da leitura. A tela sempre mostra. */
  unread: UnreadLine[]
  /** "10.125" pode ser dez mil ou dez reais, e o arquivo não deixa saber: a pessoa escolhe. */
  ask: { example: string; options: Array<{ decimal: Decimal; cents: number }> } | null
}

export interface ReadOptions {
  /** Resposta da pessoa para `ask`. */
  decimal?: Decimal
  /** Nome do arquivo: ajuda a achar o ano. */
  name?: string
}

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024
export const MAX_IMPORT_LINES = 20_000

const clean = (text: string) =>
  text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)

export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

function fail(reason: string): never {
  throw new AppError('validation', reason)
}

/** Nunca corta: um pedaço do extrato pareceria o extrato inteiro. */
function checkSize(count: number, what: string) {
  if (count <= MAX_IMPORT_LINES) return
  const n = (value: number) => value.toLocaleString('pt-BR')
  fail(`Este arquivo tem ${n(count)} ${what}, e o app lê até ${n(MAX_IMPORT_LINES)} por vez. Nada foi importado. Baixe um período menor, como um ano por vez.`)
}

/** Bancos brasileiros exportam em UTF-8 ou em Windows-1252; planilhas do Excel, às vezes em UTF-16. */
export function decodeStatement(bytes: Uint8Array): string {
  const starts = (...marks: number[]) => marks.every((mark, i) => bytes[i] === mark)
  if (starts(0x25, 0x50, 0x44, 0x46)) {
    throw new AppError('validation', 'Este arquivo é um PDF. No app do banco, escolha baixar o extrato em OFX ou CSV.')
  }
  if (starts(0x50, 0x4b, 0x03, 0x04) || starts(0xd0, 0xcf, 0x11, 0xe0)) {
    throw new AppError('validation', 'Este arquivo é uma planilha do Excel ou está compactado. Baixe o extrato em OFX ou CSV.')
  }
  if (starts(0xff, 0xfe)) return new TextDecoder('utf-16le').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

// Valores ------------------------------------------------------------------------------------
/** Separa o sinal do número. `null` = não é um valor. */
function splitAmount(raw: string): { negative: boolean; body: string } | null {
  let s = raw.replace(/[\u2212\u2013]/g, '-').replace(/\s+/g, ' ').trim()
  if (s.length > 40) return null
  const boxed = /^\((.*)\)$/.exec(s)
  if (boxed) s = boxed[1].trim()
  // Alguns bancos põem o sinal no fim: "45,90 D", "45,90-". C é crédito, D é débito.
  const suffix = /^(.*\d) ?([cd-])$/i.exec(s)
  const m = /^([+-]?) ?(?:r\$|brl)? ?([+-]?) ?(\d[\d., ]*|[.,]\d+)$/i.exec(suffix?.[1] ?? s)
  if (!m) return null
  const letter = suffix?.[2].toLowerCase()
  const signs = [m[1], m[2], letter === '-' ? '-' : '', boxed ? '-' : ''].filter(Boolean)
  // Dois sinais se contradizem, e "-10,00 C" também.
  if (signs.length > 1 || (letter === 'c' && signs[0] === '-')) return null
  return { negative: signs[0] === '-' || letter === 'd', body: m[3] }
}

/** O separador dos centavos que o próprio número entrega. `null` = não tem, ou serve dos dois jeitos ("10.125"). */
function ownDecimal(body: string): Decimal | null {
  const at = Math.max(body.lastIndexOf(','), body.lastIndexOf('.'))
  if (at < 0) return null
  const mark = body[at] as Decimal
  const other = mark === ',' ? '.' : ','
  if (body.includes(other)) return mark
  // Só o milhar se repete: 1.234.567.
  if (body.indexOf(mark) !== at) return other
  return /^[1-9]\d{0,2}$/.test(body.slice(0, at)) && body.length - at === 4 ? null : mark
}

function toCents(body: string, decimal: Decimal): number | null {
  const [whole, cents = '', extra] = body.split(decimal)
  if (extra !== undefined || !/^\d*$/.test(cents)) return null
  const groups = whole.split(whole.includes(' ') ? ' ' : decimal === ',' ? '.' : ',')
  const grouped = groups.length === 1 ? /^\d*$/.test(whole) : groups.every((g, i) => (i === 0 ? /^\d{1,3}$/ : /^\d{3}$/).test(g))
  if (!grouped) return null
  return Number(groups.join('')) * 100 + Number(cents.slice(0, 2).padEnd(2, '0')) + (cents[2] >= '5' ? 1 : 0)
}

/** Lê os valores de um arquivo. Quando um deles serve dos dois jeitos, quem decide é a coluna inteira. */
function amountReader(raws: string[], choice?: Decimal) {
  const found = new Set<Decimal>()
  for (const raw of raws) {
    const body = splitAmount(raw)?.body
    const own = body ? ownDecimal(body) : null
    if (body && own && toCents(body, own) !== null) found.add(own)
  }
  const column = found.size === 1 ? [...found][0] : choice
  let ask: StatementFile['ask'] = null
  return {
    question: () => ask,
    /** `null` = campo vazio. */
    read(raw: string): number | null {
      if (/^-?$/.test(raw.trim())) return null
      const { negative, body } = splitAmount(raw) ?? fail('Não entendi o valor.')
      const decimal = ownDecimal(body) ?? column ?? (/[.,]/.test(body) ? null : ',')
      if (!decimal) {
        ask ??= { example: body, options: (['.', ','] as const).map((d) => ({ decimal: d, cents: toCents(body, d) ?? 0 })) }
        return fail('O valor pode ser lido de dois jeitos.')
      }
      const cents = toCents(body, decimal) ?? fail('Não entendi o valor.')
      if (cents > MAX_AMOUNT_CENTS) fail('O valor é maior do que o app aceita.')
      return negative ? -cents : cents
    },
  }
}

// Datas --------------------------------------------------------------------------------------
const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

interface DateParts {
  day: number
  month: number
  year: number | null
  /** Só números: pode estar em mês/dia. */
  loose: boolean
}

function splitDate(raw: string): DateParts | null {
  const s = fold(raw.trim().slice(0, 40))
  const full = /^(\d{4})([/.-]?)(\d{2})\2(\d{2})(?!\d)/.exec(s)
  if (full) return { day: Number(full[4]), month: Number(full[3]), year: Number(full[1]), loose: false }
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?=$|[\st,])/.exec(s)
    ?? /^(\d{1,2})[\s/.-]+(?:de\s+)?([a-z]{3,9})\.?(?:[\s/.-]+(?:de\s+)?(\d{4}|\d{2}))?(?=$|[\s,])/.exec(s)
  if (!m) return null
  const loose = /\d/.test(m[2])
  const month = loose ? Number(m[2]) : MONTHS.findIndex((name) => name.startsWith(m[2])) + 1
  return { day: Number(m[1]), month, year: m[3] ? Number(m[3].padStart(4, '20')) : null, loose }
}

function toISO({ day, month }: DateParts, year: number): ISODate | null {
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return isValidISODate(iso) ? iso : null
}

/** Datas soltas no nome ou no começo do arquivo ("Período: 01/12/2026", "fatura-2026-12"). */
function datesIn(text: string): ISODate[] {
  return (text.match(/\d[\d/.-]*\d/g) ?? []).flatMap((token) => {
    const m = /^(?:(\d{4})[/-](\d{2})|(\d{1,2})[/-](\d{4}))$/.exec(token)
    const parts = m ? { day: 15, month: Number(m[2] ?? m[3]), year: Number(m[1] ?? m[4]), loose: false } : splitDate(token)
    const iso = parts?.year && parts.year >= 2000 && parts.year < 2100 ? toISO(parts, parts.year) : null
    return iso ? [iso] : []
  })
}

/** Lê as datas de um arquivo. A ordem (dia/mês ou mês/dia) e o ano que falta saem da coluna inteira. */
function dateReader(raws: string[], hint: string) {
  const all = raws.map(splitDate).filter((p) => p !== null)
  const pair = (high: number, low: number) => high > 12 && high <= 31 && low <= 12
  const dayFirst = all.some((p) => p.loose && pair(p.day, p.month))
  const monthFirst = all.some((p) => p.loose && pair(p.month, p.day))
  const order = (p: DateParts): DateParts => (monthFirst && p.loose ? { ...p, day: p.month, month: p.day } : p)
  const inRows = all.map(order).flatMap((p) => (p.year && toISO(p, p.year)) || [])
  const anchors = (inRows.length > 0 ? inRows : datesIn(hint)).sort()
  const years = [...new Set((hint.match(/\d+/g) ?? []).filter((n) => /^20\d{2}$/.test(n)))]
  const december = all.some((p) => p.year === null && order(p).month === 12)

  /** O ano que deixa a data mais perto das outras. Se dois servem, melhor não ler. */
  const withoutYear = (p: DateParts): ISODate | null => {
    // Fatura de janeiro traz compras de dezembro do ano anterior: só o ano escrito não basta.
    if (anchors.length === 0) return years.length === 1 && !december ? toISO(p, Number(years[0])) : null
    const from = anchors[0]
    const to = anchors[anchors.length - 1]
    const first = Number(from.slice(0, 4)) - 1
    const span = Number(to.slice(0, 4)) + 1 - first
    if (span > 10) return null
    const [best, second] = Array.from({ length: span + 1 }, (_, i) => toISO(p, first + i))
      .filter((on) => on !== null)
      .map((on) => ({ on, gap: Math.max(0, daysBetween(on, from), daysBetween(to, on)) }))
      .sort((a, b) => a.gap - b.gap)
    return best && (!second || best.gap * 2 < second.gap) ? best.on : null
  }

  return (raw: string): ISODate => {
    if (!raw.trim()) fail('Não encontrei a data.')
    const parts = splitDate(raw) ?? fail('Não entendi a data.')
    if (parts.loose && dayFirst && monthFirst) fail('O arquivo mistura dia/mês com mês/dia.')
    const date = order(parts)
    return (date.year ? toISO(date, date.year) : withoutYear(date)) ?? fail(date.year ? 'Não entendi a data.' : 'A data está sem o ano.')
  }
}

// Linhas -------------------------------------------------------------------------------------
interface Source { line: number; text: string }
interface Draft { bankId?: string; on: ISODate; amount: number | null; description: string; installment: StatementRow['installment'] }

/** Duas compras iguais no mesmo dia são dois lançamentos: a repetição entra na marca. */
function rowKey(seen: Map<string, number>, bankId: string, date: string, amount: number, description: string) {
  const base = [bankId, date, amount, description.toLowerCase()].join('|').slice(0, 190)
  const count = (seen.get(base) ?? 0) + 1
  seen.set(base, count)
  return count === 1 ? base : `${base}#${count}`
}

/** "2/10" ou "2 de 10" na coluna de parcela; na descrição, só com a palavra parcela (02/10 também é uma data). */
function readInstallment(cell: string, description: string): StatementRow['installment'] {
  const m = /^(?:parcela )?(\d{1,3}) ?(?:\/|de) ?(\d{1,3})$/.exec(fold(cell).replace(/\s+/g, ' '))
    ?? /\bparc(?:ela)?\.? ?(\d{1,3}) ?(?:\/|de) ?(\d{1,3})\b/.exec(fold(description))
  const [number, total] = [Number(m?.[1]), Number(m?.[2])]
  return total >= 2 && number >= 1 && number <= total ? { number, total } : null
}

const PART = /0*(\d{1,3}) ?(?:\/|de) ?0*(\d{1,3})/

function describeRow(description: string, installment: StatementRow['installment']): string {
  if (!installment) return description
  const part = `${installment.number}/${installment.total}`
  const written = PART.exec(description)
  return written && `${written[1]}/${written[2]}` === part ? description : `${description.slice(0, 112)} ${part}`
}

/** Toda linha termina em um dos dois lados: lida ou não lida, com o motivo. */
function readRows<S extends Source>(sources: S[], read: (source: S) => Draft): Pick<StatementFile, 'rows' | 'unread'> {
  const rows: StatementRow[] = []
  const unread: UnreadLine[] = []
  const seen = new Map<string, number>()
  const seenBefore = new Map<string, number>()
  for (const source of sources) {
    try {
      const { bankId = '', on, amount, description, installment } = read(source)
      if (amount === null) fail('Não encontrei o valor.')
      if (amount === 0) fail('O valor é zero.')
      const text = describeRow(description, installment)
      const key = rowKey(seen, bankId, on, amount, text)
      const old_key = rowKey(seenBefore, bankId, on, amount, description)
      rows.push({ key, occurred_on: on, amount_cents: amount, description: text, installment, ...(old_key !== key && { old_key }) })
    } catch (e) {
      if (!(e instanceof AppError)) throw e
      unread.push({ line: source.line, text: source.text.replace(/\s+/g, ' ').trim().slice(0, 300), reason: e.message })
    }
  }
  return { rows, unread }
}

function readOfx(text: string, { decimal }: ReadOptions): StatementFile {
  const field = (block: string, tag: string) => new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i').exec(block)?.[1]?.trim() ?? ''
  const chunks = text.split(/<STMTTRN>/i)
  checkSize(chunks.length - 1, 'lançamentos')
  let line = 1
  const blocks = chunks.map((chunk) => {
    const at = line
    line += chunk.split('\n').length - 1
    return { line: at, text: chunk.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0] }
  }).slice(1)
  const amounts = amountReader(blocks.map((b) => field(b.text, 'TRNAMT')), decimal)
  const read = readRows(blocks, ({ text: block }) => {
    const on = splitDate(field(block, 'DTPOSTED').slice(0, 8))
    const description = clean(field(block, 'MEMO') || field(block, 'NAME')) || 'Lançamento do extrato'
    return {
      bankId: field(block, 'FITID').slice(0, 60), description, installment: readInstallment('', description),
      on: (on?.year && toISO(on, on.year)) || fail('Não entendi a data.'), amount: amounts.read(field(block, 'TRNAMT')),
    }
  })
  return { ...read, ask: amounts.question() }
}

/**
 * Separa os campos. `null` = aspas que não fecham. Aspas no meio de um texto
 * (TV 32") não abrem nada. `strict`: depois das aspas só pode vir o separador.
 */
function splitCsv(text: string, separator: string, strict = false): string[] | null {
  const cells: string[] = []
  let cell = ''
  let quoted = false
  let boxed = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false
    } else if (c === '"') {
      if (boxed && strict) return null
      if (boxed || cell.trim() === '') quoted = boxed = true
    } else if (c === separator) {
      cells.push(cell)
      cell = ''
      boxed = false
    } else if (boxed && strict && c.trim() !== '') return null
    else cell += c
  }
  return quoted ? null : [...cells, cell].map((s) => s.trim())
}

interface CsvRecord extends Source { cells: string[] | null }

/** Um texto entre aspas pode ter quebra de linha. O limite evita que aspas esquecidas engulam o arquivo. */
const MAX_JOINED = 10
const STARTS_WITH_DATE = /^\s*"?\d{1,4}[/.-]\d{1,2}[/.-]\d/

function readRecords(lines: string[], separator: string): CsvRecord[] {
  const records: CsvRecord[] = []
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === '') continue
    let text = lines[i]
    let cells = splitCsv(text, separator)
    let last = i
    while (!cells && last + 1 < lines.length && last - i < MAX_JOINED && !STARTS_WITH_DATE.test(lines[last + 1])) {
      text += `\n${lines[++last]}`
      cells = splitCsv(text, separator, true)
    }
    records.push({ line: i + 1, text: cells ? text : lines[i], cells })
    if (cells) i = last
  }
  return records
}

const IS_DATE = /^(data|date|dt|release_date)(\b|_)/
const looksHeader = ({ cells }: CsvRecord) => !!cells && cells.length >= 2 && cells.some((c) => IS_DATE.test(fold(c)))

/** Acha sozinho as colunas de data, valor e descrição pelo cabeçalho. `null` = não tem coluna de valor. */
function readTable(records: CsvRecord[], start: number, { decimal, name = '' }: ReadOptions): StatementFile | null {
  const header = (records[start].cells ?? []).map(fold)
  const column = (...names: RegExp[]) => {
    for (const re of names) {
      const at = header.findIndex((h) => re.test(h))
      if (at >= 0) return at
    }
    return -1
  }
  const date = column(IS_DATE)
  // Cartão com compra no exterior tem uma coluna em dólar antes da coluna em reais.
  const value = column(/^valor.*r\$/, /^(valor|amount|value|transaction_net_amount)\b/)
  const kind = column(/^(deb_cred|cred_deb|d\/c|c\/d|dc|tipo|natureza)\b/)
  const credit = column(/^(credito|entrada)/)
  const debit = column(/^(debito|saida)/)
  const part = column(/^parcelas?\b/)
  const main = column(/^(descricao|estabelecimento|title|description|memo|detalhe)/, /^(historico|lancamento|titulo)/, /^(identificador|nome|transaction_type)/)
  // "Pix enviado" sozinho não diz para quem foi: junta o histórico com a descrição.
  const extra = column(/^(historico|titulo)/)
  if (value < 0 && credit < 0 && debit < 0) return null

  const width = header.reduce((last, h, i) => (h ? i + 1 : last), 0)
  const fits = ({ cells }: CsvRecord) => !cells?.slice(width).some(Boolean)
  const cell = (r: CsvRecord, at: number) => r.cells?.[at] ?? ''
  const describe = (r: CsvRecord) => {
    const parts = [extra === main ? '' : cell(r, extra), cell(r, main)]
    return clean((parts[0] && !fold(parts[1]).includes(fold(parts[0])) ? parts : parts.slice(1)).join(' ')) || 'Lançamento do extrato'
  }
  const body = records.slice(start + 1)
  const whole = body.filter(fits)
  const amounts = amountReader(whole.flatMap((r) => [cell(r, value), cell(r, credit), cell(r, debit)]), decimal)
  const dates = dateReader(whole.map((r) => cell(r, date)), [name, ...records.slice(0, start).map((r) => r.text)].join('\n'))
  const amountOf = (r: CsvRecord) => {
    const amount = amounts.read(cell(r, value))
    if (amount !== null) {
      // Valor sem sinal, com a letra de débito ou crédito em outra coluna.
      return amount > 0 && /^(d|deb|debito|saida)$/.test(fold(cell(r, kind))) ? -amount : amount
    }
    const came = amounts.read(cell(r, credit))
    const went = amounts.read(cell(r, debit))
    if (came && went) fail('Tem entrada e saída na mesma linha.')
    return came ? Math.abs(came) : went ? -Math.abs(went) : (came ?? went)
  }
  const read = readRows(body, (r) => {
    if (!r.cells) fail('Tem aspas que não fecham.')
    // Vírgula sem aspas em arquivo separado por vírgula: "-12,50" vira "-12" e "50".
    if (!fits(r)) fail('Tem mais colunas do que o cabeçalho. O valor pode estar cortado.')
    const description = describe(r)
    return { on: dates(cell(r, date)), amount: amountOf(r), description, installment: readInstallment(cell(r, part), description) }
  })
  return { ...read, ask: amounts.question() }
}

function readCsv(text: string, options: ReadOptions): StatementFile {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
  checkSize(lines.reduce((n, l) => n + (l.trim() === '' ? 0 : 1), 0), 'linhas')
  let empty: StatementFile | null = null
  for (const separator of [';', ',', '\t']) {
    const records = readRecords(lines, separator)
    const start = records.slice(0, 40).findIndex(looksHeader)
    const file = start < 0 ? null : readTable(records, start, options)
    if (file && file.rows.length > 0) return file
    empty ??= file
  }
  return empty ?? fail('Não encontrei as colunas de data e valor neste arquivo. Baixe o extrato em OFX ou em outro CSV.')
}

/** Lê o arquivo do banco. O que não deu para ler volta em `unread`, nunca some. */
export function readStatement(text: string, options: ReadOptions = {}): StatementFile {
  const file = /<OFX>|<STMTTRN>/i.test(text) ? readOfx(text, options) : readCsv(text, options)
  if (file.rows.length + file.unread.length === 0) fail('Não encontrei lançamentos neste arquivo.')
  return file
}

/** Só as linhas lidas. A tela usa `readStatement`, que também conta o que ficou de fora. */
export function parseStatement(text: string): StatementRow[] {
  const { rows } = readStatement(text)
  return rows.length > 0 ? rows : fail('Não encontrei lançamentos neste arquivo.')
}

/**
 * Põe cada linha na fatura certa. Da 2ª parcela em diante, uns bancos repetem a
 * data da compra e outros mostram a data do mês cobrado. Quem diz é o próprio
 * arquivo: a mesma compra em outras linhas ou a fatura das compras à vista.
 */
export function placeOnCard<R extends StatementRow>(rows: R[], card: CardCycle, today: ISODate = todayLocal()): R[] {
  const own = (r: R) => invoiceMonthFor(r.occurred_on, card)
  const numberOf = (r: R) => r.installment?.number ?? 1
  const newest = rows.filter((r) => numberOf(r) === 1).map(own).sort().pop() ?? invoiceMonthFor(today, card)
  const series = new Map<string, Set<number>>()
  const purchase = (r: R, when: string) => [when, r.amount_cents, r.installment?.total, fold(r.description.replace(PART, ''))].join('|')
  const sameDay = (r: R) => purchase(r, r.occurred_on)
  const monthly = (r: R) => purchase(r, addMonths(monthKey(r.occurred_on), 1 - numberOf(r)))
  for (const r of rows) {
    if (r.installment) for (const key of [sameDay(r), monthly(r)]) series.set(key, (series.get(key) ?? new Set()).add(numberOf(r)))
  }
  const repeats = (key: string) => (series.get(key)?.size ?? 0) > 1
  const distance = (month: MonthKey) => Math.abs(monthDiff(newest, month))

  return rows.map((r) => {
    const later = numberOf(r) - 1
    const month = own(r)
    const moved = addMonths(month, later)
    const bought = later > 0 && (repeats(sameDay(r)) || (!repeats(monthly(r)) && distance(moved) < distance(month)))
    if (!bought) return { ...r, invoice_month: month }
    // Mesma regra da compra parcelada feita no app: cada parcela conta no mês dela.
    const occurred_on = dateInMonth(addMonths(monthKey(r.occurred_on), later), dayOfMonth(r.occurred_on))
    return { ...r, invoice_month: moved, bought_on: r.occurred_on, occurred_on }
  })
}

const GUESSES: Array<[RegExp, Category]> = [
  [/mercado|supermerc|padaria|restaur|lanch|ifood|pizza|acougue|hortifruti|cafe/, 'alimentação'],
  [/\buber\b|99 ?(app|pop|taxi)|\bposto\b|combust|gasolina|estaciona|\bmetro\b|onibus|pedagio/, 'transporte'],
  [/aluguel|condominio|energia|\benel\b|cemig|copel|\blight\b|\bagua\b|sabesp|internet|\bvivo\b|\bclaro\b|\btim\b|\bgas\b/, 'moradia'],
  [/farmacia|drogaria|drogasil|droga raia|hospital|clinica|laborat|dentista|unimed/, 'saúde'],
  [/netflix|spotify|cinema|\bsteam|playstation|xbox|disney|\bshow\b|ingresso/, 'lazer'],
  [/escola|faculdade|\bcurso|udemy|\balura\b|livraria/, 'educação'],
  [/renner|riachuelo|c&a|zara|calcado|roupa|vestuario/, 'vestuário'],
]
export function guessCategory(description: string, income: boolean): Category {
  if (income) return 'receita'
  const text = fold(description)
  return GUESSES.find(([re]) => re.test(text))?.[1] ?? 'outros'
}

export interface ImportTarget { account_id?: string | null; card_id?: string | null }

const importedOn = (data: VaultData, target: ImportTarget) =>
  data.transactions.filter((t) => t.import_key && (target.card_id ? t.card_id === target.card_id : t.account_id === target.account_id))

/** Marcas das linhas de extrato que já estão no app nesta conta ou cartão. */
export function duplicateKeys(data: VaultData, target: ImportTarget): Set<string> {
  return new Set(importedOn(data, target).map((t) => t.import_key as string))
}

/** Diz se uma linha já foi importada, também pelas versões antigas. */
export function importedBefore(data: VaultData, target: ImportTarget): (row: StatementRow) => boolean {
  const stored = importedOn(data, target)
  const byKey = new Map(stored.map((t) => [t.import_key as string, t]))
  const card = data.credit_cards.find((c) => c.id === target.card_id)
  return (row) => {
    if (byKey.has(row.key)) return true
    const old = row.old_key ? byKey.get(row.old_key) : undefined
    const at = Date.parse(old?.created_at ?? '')
    if (!old || !card || !row.invoice_month || !row.bought_on || Number.isNaN(at)) return !!old
    // A marca antiga era igual para todas as parcelas da compra. A linha só é a mesma se já tinha
    // sido cobrada naquela importação: vale a fatura mais nova do lote ou, sem lote, a do dia.
    const batch = stored.filter((t) => Math.abs(Date.parse(t.created_at) - at) < 10_000)
    const newest = batch.length > 1 ? batch.map((t) => t.invoice_month ?? '').sort().pop() : invoiceMonthFor(todayLocal(new Date(at)), card)
    return row.invoice_month <= (newest ?? '')
  }
}

/** A pessoa quis importar de novo uma linha igual: a marca ganha o próximo número livre. */
function freeKey(known: Set<string>, key: string): string {
  if (!known.has(key)) return key
  const base = key.replace(/#\d+$/, '')
  let n = 2
  while (known.has(`${base}#${n}`)) n++
  return `${base}#${n}`
}

export type ImportLine = StatementRow & {
  category?: Category
  /** Já foi importada, mas a pessoa marcou mesmo assim. */
  again?: boolean
}

/**
 * Lança as linhas escolhidas. Em cartão, bancos costumam mostrar compra como
 * valor positivo; `invert` troca o sinal.
 */
export function importStatement(data: VaultData, rows: ImportLine[], target: ImportTarget & { invert?: boolean }): number {
  const card = target.card_id ? data.credit_cards.find((c) => c.id === target.card_id) : null
  const account = target.account_id ? data.accounts.find((a) => a.id === target.account_id) : null
  if (!card && !account) throw new AppError('validation', 'Escolha a conta ou o cartão.')
  const isKnown = importedBefore(data, target)
  const known = duplicateKeys(data, target)
  // Linhas que vêm da conferência já têm a fatura, calculada com o arquivo inteiro.
  const placed = card && !rows.some((r) => r.invoice_month) ? placeOnCard(rows, card) : rows
  let count = 0
  for (const row of placed) {
    if (!row.again && (isKnown(row) || known.has(row.key))) continue
    const signed = target.invert ? -row.amount_cents : row.amount_cents
    const income = signed > 0
    const import_key = freeKey(known, row.key)
    pushTransaction(data, {
      type: income ? 'income' : 'expense', amount_cents: Math.abs(signed), description: row.description,
      category: row.category ?? guessCategory(row.description, income), occurred_on: row.occurred_on,
      account_id: card ? null : (account?.id ?? null), card_id: card?.id ?? null,
      invoice_month: card ? (row.invoice_month ?? invoiceMonthFor(row.occurred_on, card)) : null, payment_method: card ? 'credito' : null,
      import_key,
    })
    known.add(import_key)
    count++
  }
  return count
}

// "Baixar meus dados" da versão com login -----------------------------------------------------------
type Loose = Record<string, unknown>

/** Converte o arquivo `maxfinance-meus-dados-*.json` da versão online. */
export function convertOnlineExport(raw: unknown, now: Date = new Date()): VaultData {
  const tables = (raw as { data?: Loose } | null)?.data
  const rows = (name: string) => (Array.isArray(tables?.[name]) ? (tables[name] as Loose[]) : null)
  if (!tables || !rows('accounts') || !rows('transactions')) {
    throw new AppError('validation', 'Este arquivo não é o "Baixar meus dados" do MAXFinance.')
  }
  // O banco online devolve alguns inteiros como texto.
  const fix = (row: Loose): Loose => Object.fromEntries(
    Object.entries(row).map(([k, val]) => [k, k.endsWith('_cents') && val !== null ? Number(val) : val]),
  )
  const base = emptyData(now)
  const stamp = (row: Loose) => ({ created_at: base.created_at, ...fix(row) })
  const table = (name: string) => (rows(name) ?? []).map(stamp)
  try {
    return validateImported({
      ...base,
      display_name: (rows('profiles')?.[0]?.display_name as string | null) ?? null,
      accounts: table('accounts'),
      credit_cards: table('credit_cards'),
      recurring_bills: table('recurring_bills'),
      recurring_incomes: table('recurring_incomes'),
      bill_occurrences: table('bill_occurrences'),
      income_occurrences: table('income_occurrences'),
      transactions: table('transactions'),
    })
  } catch (e) {
    if (e instanceof AppError) throw e
    throw new AppError('validation', 'O arquivo está incompleto ou foi alterado.')
  }
}

/** Planilha com todos os lançamentos. Sai SEM criptografia: a tela avisa antes. */
export function transactionsToCsv(data: VaultData): string {
  const accounts = new Map(data.accounts.map((a) => [a.id, a.name]))
  const cards = new Map(data.credit_cards.map((c) => [c.id, c.name]))
  const cell = (value: string) => {
    // Texto começando com = + - @ viraria fórmula ao abrir no Excel.
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
    return `"${safe.replace(/"/g, '""')}"`
  }
  const money = (cents: number) => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)},${String(Math.abs(cents) % 100).padStart(2, '0')}`
  const types = { income: 'entrada', expense: 'gasto', transfer: 'transferência' }
  const lines = [...data.transactions]
    .sort((a, b) => a.occurred_on.localeCompare(b.occurred_on))
    .map((t) => [
      t.occurred_on, types[t.type], cell(t.description), t.category, money(t.type === 'expense' ? -t.amount_cents : t.amount_cents),
      cell(accounts.get(t.account_id ?? '') ?? ''), cell(cards.get(t.card_id ?? '') ?? ''), t.invoice_month ?? '',
      t.installment_total ? `${t.installment_number}/${t.installment_total}` : '',
    ].join(';'))
  return `\uFEFF${['data;tipo;descrição;categoria;valor;conta;cartão;fatura;parcela', ...lines].join('\r\n')}\r\n`
}

