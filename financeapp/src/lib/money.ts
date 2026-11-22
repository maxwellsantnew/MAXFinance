/**
 * Dinheiro no app é sempre um inteiro em centavos (R$ 1.234,56 = 123456).
 * Nunca some valores em ponto flutuante: 0.1 + 0.2 !== 0.3.
 */

/** Maior valor aceito em um lançamento: R$ 10.000.000,00. */
export const MAX_AMOUNT_CENTS = 1_000_000_000

const THOUSANDS_GROUPED = /^\d{1,3}(\.\d{3})+$/

/**
 * Converte um texto digitado no formato brasileiro para centavos.
 *
 *   parseBRL("1.234,56")  -> 123456
 *   parseBRL("R$ 10")     -> 1000
 *   parseBRL("0,5")       -> 50
 *   parseBRL("1.234")     -> 123400   (ponto como separador de milhar)
 *   parseBRL("12.5")      -> 1250     (um ponto seguido de 1–2 dígitos = decimal)
 *   parseBRL("1,234")     -> null     (mais de 2 casas decimais)
 *
 * Retorna `null` quando o texto não é um valor válido.
 */
export function parseBRL(input: string): number | null {
  if (typeof input !== 'string') return null
  let s = input.trim().replace(/\s+/g, '')
  let negative = false
  if (s.startsWith('-')) {
    negative = true
    s = s.slice(1)
  }
  s = s.replace(/^R\$/i, '')
  if (s.startsWith('-') && !negative) {
    negative = true
    s = s.slice(1)
  }
  if (!s || !/\d/.test(s) || !/^[\d.,]+$/.test(s)) return null

  let intPart: string
  let decPart = ''
  const commas = s.split(',').length - 1

  if (commas > 1) return null
  if (commas === 1) {
    ;[intPart, decPart] = s.split(',')
    if (intPart.includes('.')) {
      if (!THOUSANDS_GROUPED.test(intPart)) return null
      intPart = intPart.replace(/\./g, '')
    }
  } else {
    const dots = s.split('.').length - 1
    if (dots === 0) {
      intPart = s
    } else if (dots === 1 && /^\d+\.\d{1,2}$/.test(s)) {
      ;[intPart, decPart] = s.split('.')
    } else if (THOUSANDS_GROUPED.test(s)) {
      intPart = s.replace(/\./g, '')
    } else {
      return null
    }
  }

  if (intPart === '') intPart = '0'
  if (!/^\d+$/.test(intPart)) return null
  if (decPart.length > 2 || (decPart !== '' && !/^\d+$/.test(decPart))) return null

  const cents = Number(intPart) * 100 + Number(decPart.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) return null
  return negative ? -cents : cents
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/**
 * Formata centavos como moeda brasileira: formatBRL(123456) -> "R$ 1.234,56".
 * Implementação própria (sem Intl) para dar o mesmo resultado em qualquer
 * navegador e no servidor.
 */
export function formatBRL(cents: number, options: { signed?: boolean } = {}): string {
  const value = Number.isFinite(cents) ? Math.round(cents) : 0
  const abs = Math.abs(value)
  const integer = groupThousands(Math.floor(abs / 100).toString())
  const decimals = (abs % 100).toString().padStart(2, '0')
  const sign = value < 0 ? '-' : options.signed && value > 0 ? '+' : ''
  return `${sign}R$ ${integer},${decimals}`
}

/** Valor para preencher um campo de edição: 123456 -> "1.234,56". */
export function formatCentsForInput(cents: number): string {
  return formatBRL(cents).replace(/^-?R\$ /, cents < 0 ? '-' : '')
}

/** Rótulo curto para eixos de gráfico: 123456 -> "R$ 1,2 mil". */
export function formatBRLCompact(cents: number): string {
  const reais = cents / 100
  const abs = Math.abs(reais)
  if (abs >= 1_000_000) return `R$ ${(reais / 1_000_000).toFixed(1).replace('.', ',')} mi`
  if (abs >= 1_000) return `R$ ${(reais / 1_000).toFixed(1).replace('.', ',')} mil`
  return `R$ ${Math.round(reais)}`
}

/** Converte um valor em reais vindo do formato antigo (float) para centavos. */
export function reaisToCents(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const cents = Math.round(value * 100)
  return Number.isSafeInteger(cents) ? cents : null
}

/** Soma uma lista de centavos (inteiros). */
export function sumCents(values: Iterable<number>): number {
  let total = 0
  for (const v of values) total += v
  return total
}
