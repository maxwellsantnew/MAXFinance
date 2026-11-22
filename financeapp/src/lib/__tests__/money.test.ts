import { describe, expect, it } from 'vitest'
import { formatBRL, formatCentsForInput, parseBRL, reaisToCents, sumCents } from '@/lib/money'

describe('parseBRL', () => {
  it.each([
    ['1.234,56', 123456],
    ['1234,56', 123456],
    ['R$ 1.234,56', 123456],
    ['R$1.234,56', 123456],
    ['  10  ', 1000],
    ['0,5', 50],
    [',99', 99],
    ['1,', 100],
    ['1.234', 123400],
    ['1.234.567,89', 123456789],
    ['12.5', 1250],
    ['1234.56', 123456],
    ['-1.000,00', -100000],
    ['R$ -50,00', -5000],
    ['10.000.000,00', 1000000000],
  ])('%s -> %i', (input, expected) => {
    expect(parseBRL(input)).toBe(expected)
  })

  it('não confunde o ponto de milhar com decimal (bug antigo: parseFloat dava 1.234)', () => {
    expect(parseBRL('1.234,56')).not.toBe(123)
    expect(parseBRL('1.234,56')).toBe(123456)
  })

  it.each(['', '   ', 'abc', ',', '1,234', '1,2,3', '12.34.5', '1.23.456', '1.2345', 'R$', '--5', '1e3', '10,0a'])(
    'rejeita %j',
    (input) => {
      expect(parseBRL(input)).toBeNull()
    },
  )
})

describe('formatBRL', () => {
  it.each([
    [123456, 'R$ 1.234,56'],
    [0, 'R$ 0,00'],
    [5, 'R$ 0,05'],
    [100, 'R$ 1,00'],
    [1000000000, 'R$ 10.000.000,00'],
    [-123456, '-R$ 1.234,56'],
  ])('%i -> %s', (cents, expected) => {
    expect(formatBRL(cents)).toBe(expected)
  })

  it('mostra o sinal de + quando pedido', () => {
    expect(formatBRL(1000, { signed: true })).toBe('+R$ 10,00')
    expect(formatBRL(-1000, { signed: true })).toBe('-R$ 10,00')
  })

  it('ida e volta com parseBRL', () => {
    for (const cents of [1, 99, 100, 123456, 987654321]) {
      expect(parseBRL(formatBRL(cents))).toBe(cents)
      expect(parseBRL(formatCentsForInput(cents))).toBe(cents)
    }
  })
})

describe('centavos inteiros', () => {
  it('evita o erro de ponto flutuante (0,1 + 0,2)', () => {
    expect(0.1 + 0.2).not.toBe(0.3)
    expect(sumCents([parseBRL('0,10')!, parseBRL('0,20')!])).toBe(parseBRL('0,30'))
  })

  it('converte valores antigos em reais (float) para centavos', () => {
    expect(reaisToCents(1234.56)).toBe(123456)
    expect(reaisToCents(0.1 + 0.2)).toBe(30)
    expect(reaisToCents(Number.NaN)).toBeNull()
    expect(reaisToCents('10')).toBeNull()
  })
})
