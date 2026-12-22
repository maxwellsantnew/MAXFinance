/**
 * Entrada de dados por arquivo: extrato do banco (OFX e CSV) e o "Baixar meus
 * dados" da versão antiga do app. Tudo é lido no próprio aparelho.
 */
import { AppError } from '../errors'
import { isValidISODate, type ISODate } from '../dates'
import { MAX_AMOUNT_CENTS, parseBRL } from '../money'
import { invoiceMonthFor } from '../invoice'
import { pushTransaction } from './ledger'
import { emptyData, validateImported, type VaultData } from './schema'
import type { Category } from '../categories'

export interface StatementRow {
  key: string
  occurred_on: ISODate
  /** Positivo = entrou, negativo = saiu. */
  amount_cents: number
  description: string
}

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024
const MAX_ROWS = 20_000

const clean = (text: string) =>
  text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)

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

function numberToCents(raw: string): number | null {
  // Alguns bancos põem o sinal no fim: "45,90 D", "45,90-". C é crédito, D é débito.
  const suffix = /^(.*\d)\s*([cd-])$/i.exec(raw.trim())
  const s = (suffix?.[1] ?? raw).trim().replace(/\u2212/g, '-').replace(/^\+/, '')
  // Ponto decimal sem separador de milhar. "1.234" fica para o parseBRL: aqui é mil.
  const cents = /^-?\d+(\.(\d{1,2}|\d{4,}))?$/.test(s) ? Math.round(Number(s) * 100) : parseBRL(s)
  if (cents === null || !Number.isSafeInteger(cents)) return null
  return suffix && suffix[2].toLowerCase() !== 'c' ? -Math.abs(cents) : cents
}

export function parseOfx(text: string): StatementRow[] {
  const field = (block: string, tag: string) => new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i').exec(block)?.[1]?.trim() ?? ''
  const seen = new Map<string, number>()
  return text.split(/<STMTTRN>/i).slice(1, MAX_ROWS + 1).flatMap((chunk) => {
    const block = chunk.split(/<\/STMTTRN>/i)[0]
    const date = field(block, 'DTPOSTED').slice(0, 8).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')
    const amount = numberToCents(field(block, 'TRNAMT'))
    if (!isValidISODate(date) || !amount || Math.abs(amount) > MAX_AMOUNT_CENTS) return []
    const description = clean(field(block, 'MEMO') || field(block, 'NAME')) || 'Lançamento do extrato'
    return [{ key: rowKey(seen, field(block, 'FITID').slice(0, 60), date, amount, description), occurred_on: date, amount_cents: amount, description }]
  })
}

/** Duas compras iguais no mesmo dia são dois lançamentos: a repetição entra na marca. */
function rowKey(seen: Map<string, number>, bankId: string, date: string, amount: number, description: string) {
  const base = [bankId, date, amount, description.toLowerCase()].join('|').slice(0, 190)
  const count = (seen.get(base) ?? 0) + 1
  seen.set(base, count)
  return count === 1 ? base : `${base}#${count}`
}

function splitCsv(line: string, separator: string): string[] {
  const cells: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === separator) { cells.push(cell); cell = '' } else cell += c
  }
  return [...cells, cell].map((s) => s.trim())
}

export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

function parseDate(raw: string): ISODate | null {
  const s = raw.trim().slice(0, 10)
  if (isValidISODate(s)) return s
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(raw.trim())
  if (compact && isValidISODate(compact.slice(1).join('-'))) return compact.slice(1).join('-')
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(raw.trim().split(' ')[0])
  if (!m) return null
  const iso = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return isValidISODate(iso) ? iso : null
}

/** Acha sozinho as colunas de data, valor e descrição pelo cabeçalho. */
export function parseCsv(text: string): StatementRow[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '').slice(0, MAX_ROWS + 50)
  const isDate = /^(data|date|dt|release_date)(\b|_)/
  const looksHeader = (cells: string[]) => cells.some((c) => isDate.test(fold(c))) && cells.length >= 2
  for (const separator of [';', ',', '\t']) {
    const start = lines.slice(0, 40).findIndex((l) => looksHeader(splitCsv(l, separator)))
    if (start < 0) continue
    const header = splitCsv(lines[start], separator).map(fold)
    const column = (...names: RegExp[]) => {
      for (const name of names) {
        const at = header.findIndex((h) => name.test(h))
        if (at >= 0) return at
      }
      return -1
    }
    const date = column(isDate)
    // Cartão com compra no exterior tem uma coluna em dólar antes da coluna em reais.
    const value = column(/^valor.*r\$/, /^(valor|amount|value|transaction_net_amount)\b/)
    const kind = column(/^(deb_cred|cred_deb|d\/c|c\/d|dc|tipo|natureza)\b/)
    const credit = column(/^(credito|entrada)/)
    const debit = column(/^(debito|saida)/)
    const main = column(/^(descricao|estabelecimento|title|description|memo|detalhe)/, /^(historico|lancamento|titulo)/, /^(identificador|nome|transaction_type)/)
    // "Pix enviado" sozinho não diz para quem foi: junta o histórico com a descrição.
    const extra = column(/^(historico|titulo)/)
    const describe = (cells: string[]) => {
      const parts = [extra === main ? '' : (cells[extra] ?? ''), cells[main] ?? '']
      return clean((parts[0] && !fold(parts[1]).includes(fold(parts[0])) ? parts : parts.slice(1)).join(' '))
    }
    if (value < 0 && credit < 0 && debit < 0) continue
    const seen = new Map<string, number>()
    const rows = lines.slice(start + 1).flatMap((line): StatementRow[] => {
      const cells = splitCsv(line, separator)
      const on = parseDate(cells[date] ?? '')
      let amount = value >= 0 ? numberToCents(cells[value] ?? '') : null
      // Valor sem sinal, com a letra de débito ou crédito em outra coluna.
      const side = /^(d|deb|debito|saida|c|cred|credito|entrada)$/.exec(fold(cells[kind] ?? ''))?.[1]
      if (amount !== null && amount > 0 && side && /^(d|s)/.test(side)) amount = -amount
      if (amount === null && credit >= 0 && cells[credit]) amount = Math.abs(numberToCents(cells[credit]) ?? 0) || null
      if (amount === null && debit >= 0 && cells[debit]) amount = -Math.abs(numberToCents(cells[debit]) ?? 0) || null
      if (!on || !amount || Math.abs(amount) > MAX_AMOUNT_CENTS) return []
      const description = describe(cells) || 'Lançamento do extrato'
      return [{ key: rowKey(seen, '', on, amount, description), occurred_on: on, amount_cents: amount, description }]
    })
    if (rows.length > 0) return rows
  }
  throw new AppError('validation', 'Não encontrei as colunas de data e valor neste arquivo. Baixe o extrato em OFX ou em outro CSV.')
}

export function parseStatement(text: string): StatementRow[] {
  const rows = /<OFX>|<STMTTRN>/i.test(text) ? parseOfx(text) : parseCsv(text)
  if (rows.length === 0) throw new AppError('validation', 'Não encontrei lançamentos neste arquivo.')
  return rows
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

/** Quais linhas do extrato já estão no app nesta conta ou cartão. */
export function duplicateKeys(data: VaultData, target: { account_id?: string | null; card_id?: string | null }): Set<string> {
  return new Set(data.transactions
    .filter((t) => t.import_key && (target.card_id ? t.card_id === target.card_id : t.account_id === target.account_id))
    .map((t) => t.import_key as string))
}

/**
 * Lança as linhas escolhidas. Em cartão, bancos costumam mostrar compra como
 * valor positivo; `invert` troca o sinal.
 */
export function importStatement(
  data: VaultData,
  rows: Array<StatementRow & { category?: Category }>,
  target: { account_id?: string | null; card_id?: string | null; invert?: boolean },
): number {
  const card = target.card_id ? data.credit_cards.find((c) => c.id === target.card_id) : null
  const account = target.account_id ? data.accounts.find((a) => a.id === target.account_id) : null
  if (!card && !account) throw new AppError('validation', 'Escolha a conta ou o cartão.')
  const known = duplicateKeys(data, target)
  let count = 0
  for (const row of rows) {
    if (known.has(row.key)) continue
    const signed = target.invert ? -row.amount_cents : row.amount_cents
    const income = signed > 0
    pushTransaction(data, {
      type: income ? 'income' : 'expense', amount_cents: Math.abs(signed), description: row.description,
      category: row.category ?? guessCategory(row.description, income), occurred_on: row.occurred_on,
      account_id: card ? null : (account?.id ?? null), card_id: card?.id ?? null,
      invoice_month: card ? invoiceMonthFor(row.occurred_on, card) : null, payment_method: card ? 'credito' : null,
      import_key: row.key,
    })
    known.add(row.key)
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

