import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signedCents } from '@/components/banks/balance'
import { invoiceState } from '@/components/banks/invoices'
import { dueHref } from '@/components/home/logic'
import { isRoundedRate, onDay, parseRate, rateText } from '@/components/plans/logic'
import { aboutEach, describeSplit } from '@/components/transactions/installments'
import { keyboardSpace } from '@/components/ui/keyboard'
import * as L from '@/lib/engine/ledger'
import { emptyData } from '@/lib/engine/schema'
import { formatBRL } from '@/lib/money'
import { checkDay, readDay, watchDay } from '@/lib/queries'

describe('o dia de hoje', () => {
  // 21/12/2026 às 23h em São Paulo.
  beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-22T02:00:00Z') }) })
  afterEach(() => { vi.useRealTimers() })

  it('muda sozinho à meia-noite de São Paulo e avisa uma vez só', () => {
    checkDay()
    const listener = vi.fn()
    const stop = watchDay(listener)
    expect(readDay()).toBe('2026-12-21')
    vi.advanceTimersByTime(59 * 60_000)
    checkDay()
    expect(listener).not.toHaveBeenCalled()
    vi.advanceTimersByTime(60_000)
    expect(readDay()).toBe('2026-12-22')
    expect(listener).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(24 * 3_600_000)
    expect(readDay()).toBe('2026-12-23')
    expect(listener).toHaveBeenCalledTimes(2)
    stop()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ao voltar depois de uma noite com o relógio parado, acerta na hora', () => {
    checkDay()
    const listener = vi.fn()
    const stop = watchDay(listener)
    vi.setSystemTime(new Date('2027-01-02T12:00:00Z'))
    checkDay()
    expect([readDay(), listener.mock.calls.length]).toEqual(['2027-01-02', 1])
    stop()
    // Sem ninguém olhando (app bloqueado), quem chegar depois já vê o dia certo.
    vi.setSystemTime(new Date('2027-01-05T12:00:00Z'))
    watchDay(() => {})()
    expect(readDay()).toBe('2027-01-05')
  })
})

describe('textos e campos', () => {
  it('diz o dia do aperto, com o ano só quando está longe', () => {
    expect([onDay('2026-12-21', '2026-12-21'), onDay('2027-01-05', '2026-12-21'), onDay('2028-01-05', '2026-12-21')])
      .toEqual(['hoje', 'em 5 de janeiro', 'em 5 de janeiro de 2028'])
  })

  it('aceita juros com 3 casas e avisa como vai contar', () => {
    expect([parseRate('1,995'), parseRate('2.345%'), parseRate('0.995'), parseRate(',5'), parseRate('2,')]).toEqual([200, 235, 100, 50, 200])
    expect([parseRate('1,2,3'), parseRate('1.234,5'), parseRate(',')]).toEqual([null, null, null])
    expect([isRoundedRate('1,995'), isRoundedRate('1,99')]).toEqual([true, false])
    expect(rateText(parseRate('2,345') as number)).toBe('2,35')
  })

  it('parcelas que não dividem exato nunca somam mais que o total', () => {
    expect(aboutEach(10_000, 3, formatBRL)).toBe('cerca de R$ 33,33')
    expect(aboutEach(12_000, 3, formatBRL)).toBe('R$ 40,00')
    expect(describeSplit(10_000, 3, formatBRL)).toBe('1x de R$ 33,34 e 2x de R$ 33,33')
  })

  it('saldo negativo sem precisar do sinal de menos', () => {
    expect(signedCents({ text: '1.234,56', negative: true })).toBe(-123_456)
    expect(signedCents({ text: '50', negative: false })).toBe(5_000)
    expect(Object.is(signedCents({ text: '', negative: true }), 0)).toBe(true)
    expect(signedCents({ text: '1,2,3', negative: true })).toBeNull()
  })

  it('cada atraso leva para onde se resolve', () => {
    expect([dueHref('bill'), dueHref('invoice'), dueHref('debt')]).toEqual(['/contas', '/bancos#cartoes', '/planos#dividas'])
  })

  it('fatura aberta e paga diz as duas coisas', () => {
    const d = emptyData()
    const today = '2026-12-21'
    vi.useFakeTimers({ now: new Date('2026-12-21T15:00:00Z') })
    const bank = L.createAccount(d, { name: 'Banco', type: 'corrente', opening_balance_cents: 100_000, opening_date: today })
    const card = L.createCard(d, { name: 'Roxo', limit_cents: 100_000, closing_day: 28, due_day: 5 })
    L.createTransaction(d, { type: 'expense', amount_cents: 5_000, description: 'x', category: 'outros', occurred_on: today, card_id: card.id })
    const state = () => { const [c] = L.listCards(d, today); return invoiceState(c.open_invoice!, c) }
    expect(state()).toBe('aberta')
    L.payInvoice(d, card.id, { invoice_month: '2027-01', account_id: bank.id, amount_cents: 5_000, paid_on: today })
    expect(state()).toBe('aberta, já paga')
    vi.useRealTimers()
  })
})

describe('teclado do celular', () => {
  it('mede o que ele cobre e ignora barras do navegador e tela ampliada', () => {
    expect(keyboardSpace(852, { height: 852, offsetTop: 0, scale: 1 })).toBeNull()
    expect(keyboardSpace(852, { height: 780, offsetTop: 0, scale: 1 })).toBeNull()
    expect(keyboardSpace(852, { height: 516, offsetTop: 0, scale: 1 })).toEqual({ inset: 336, visible: 516 })
    // O iPhone às vezes desliza a tela para mostrar o campo.
    expect(keyboardSpace(852, { height: 516, offsetTop: 200, scale: 1 })).toEqual({ inset: 136, visible: 516 })
    expect(keyboardSpace(852, { height: 426, offsetTop: 100, scale: 2 })).toBeNull()
  })
})
