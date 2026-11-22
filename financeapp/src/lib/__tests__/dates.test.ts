import { describe, expect, it } from 'vitest'
import {
  addDays, addMonths, currentMonthKey, dateInMonth, daysInMonth, formatDateBR, isValidISODate,
  isValidMonthKey, monthDiff, monthEnd, monthKey, monthLabel, todayLocal,
} from '@/lib/dates'

// 31/10/2026 às 22:30 em São Paulo (UTC-3) = 01/11/2026 às 01:30 em UTC.
const OCT_31_2230_SP = new Date('2026-11-01T01:30:00Z')

describe('virada do mês em São Paulo', () => {
  it('31/10 às 22:30 ainda é 31/10 (e não 01/11 como em UTC)', () => {
    expect(OCT_31_2230_SP.toISOString().slice(0, 10)).toBe('2026-11-01') // o bug antigo
    expect(todayLocal(OCT_31_2230_SP)).toBe('2026-10-31')
  })

  it('o gasto feito nesse momento entra em outubro', () => {
    expect(monthKey(OCT_31_2230_SP)).toBe('2026-10')
    expect(currentMonthKey(OCT_31_2230_SP)).toBe('2026-10')
    expect(monthKey(todayLocal(OCT_31_2230_SP))).toBe('2026-10')
  })

  it('à meia-noite de São Paulo já é novembro', () => {
    const midnightSP = new Date('2026-11-01T03:00:00Z')
    expect(todayLocal(midnightSP)).toBe('2026-11-01')
    expect(monthKey(midnightSP)).toBe('2026-11')
  })

  it('não depende do fuso do processo', () => {
    // O cálculo usa America/Sao_Paulo explicitamente, não o TZ do sistema.
    expect(todayLocal(new Date('2026-01-01T02:59:59Z'))).toBe('2025-12-31')
    expect(todayLocal(new Date('2026-01-01T03:00:00Z'))).toBe('2026-01-01')
  })
})

describe('addMonths', () => {
  it.each([
    ['2026-11', 1, '2026-12'],
    ['2026-12', 1, '2027-01'],
    ['2026-01', -1, '2025-12'],
    ['2026-03', -14, '2025-01'],
    ['2026-05', 0, '2026-05'],
    ['2026-05', 24, '2028-05'],
  ])('addMonths(%s, %i) = %s', (key, n, expected) => {
    expect(addMonths(key, n)).toBe(expected)
  })

  it('rejeita mês inválido', () => {
    expect(() => addMonths('2026-13', 1)).toThrow(RangeError)
    expect(() => addMonths('2026-1', 1)).toThrow(RangeError)
  })

  it('monthDiff', () => {
    expect(monthDiff('2025-11', '2026-02')).toBe(3)
    expect(monthDiff('2026-02', '2025-11')).toBe(-3)
  })
})

describe('dias do mês', () => {
  it('meses curtos e ano bissexto', () => {
    expect(daysInMonth('2026-02')).toBe(28)
    expect(daysInMonth('2028-02')).toBe(29)
    expect(daysInMonth('2026-04')).toBe(30)
    expect(monthEnd('2026-02')).toBe('2026-02-28')
  })

  it('dia 31 vira o último dia em meses mais curtos', () => {
    expect(dateInMonth('2026-02', 31)).toBe('2026-02-28')
    expect(dateInMonth('2026-04', 31)).toBe('2026-04-30')
    expect(dateInMonth('2026-01', 31)).toBe('2026-01-31')
    expect(dateInMonth('2026-01', 0)).toBe('2026-01-01')
  })

  it('addDays atravessa meses e anos', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
})

describe('validação e formatação', () => {
  it('valida datas e meses', () => {
    expect(isValidISODate('2026-02-29')).toBe(false)
    expect(isValidISODate('2028-02-29')).toBe(true)
    expect(isValidISODate('2026-13-01')).toBe(false)
    expect(isValidISODate('31/10/2026')).toBe(false)
    expect(isValidMonthKey('2026-11')).toBe(true)
    expect(isValidMonthKey('2026-00')).toBe(false)
  })

  it('formata em pt-BR', () => {
    expect(formatDateBR('2026-10-31')).toBe('31/10/2026')
    expect(monthLabel('2026-11')).toBe('Novembro 2026')
    expect(monthLabel('2026-03', 'long')).toBe('março de 2026')
  })
})
