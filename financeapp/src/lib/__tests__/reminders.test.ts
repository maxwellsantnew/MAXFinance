import { describe, expect, it } from 'vitest'
import type { Due } from '../engine/planning'
import { MAX_REMINDERS, planReminders } from '../reminders'

const due = (due_on: string | null, extra: Partial<Due> = {}): Due => ({
  kind: 'bill', id: `${due_on}`, label: 'Aluguel', due_on, amount_cents: 130_000, ...extra,
})
/** 22/12/2026 às 10h em São Paulo. */
const NOW = new Date('2026-12-22T13:00:00Z')
const at = (days_before: number, hour = 9) => ({ enabled: true, days_before, hour })

describe('lembretes', () => {
  it('desligado não agenda nada', () => {
    expect(planReminders([due('2026-12-28')], { ...at(1), enabled: false }, NOW)).toEqual([])
  })

  it('avisa na antecedência e na hora escolhidas, no horário de São Paulo', () => {
    const [r] = planReminders([due('2026-12-28')], at(1), NOW)
    expect(r.at.toISOString()).toBe('2026-12-27T12:00:00.000Z')
    expect(r.body).toBe('Você tem 1 conta para pagar amanhã.')
    expect(r.id).toBe(20261227)
  })

  it('junta as contas do mesmo dia em um aviso, sem valor nem nome', () => {
    const plan = planReminders([due('2026-12-28'), due('2026-12-28', { label: 'Internet', kind: 'invoice' }), due('2026-12-30')], at(3), NOW)
    expect(plan.map((r) => r.body)).toEqual(['Você tem 2 contas para pagar em 3 dias.', 'Você tem 1 conta para pagar em 3 dias.'])
    expect(JSON.stringify(plan)).not.toMatch(/Aluguel|Internet|1300|R\$/)
  })

  it('no próprio dia diz "hoje"', () => {
    expect(planReminders([due('2026-12-25')], at(0), NOW)[0].body).toBe('Você tem 1 conta para pagar hoje.')
  })

  it('se a hora certa já passou, usa a próxima que ainda serve', () => {
    // Vence amanhã; o aviso de hoje às 9h já passou.
    const [late] = planReminders([due('2026-12-23')], at(1, 9), NOW)
    expect(late.at.toISOString()).toBe('2026-12-23T12:00:00.000Z')
    expect(late.body).toContain('hoje')
    // Às 18h de hoje ainda dá tempo.
    expect(planReminders([due('2026-12-23')], at(1, 18), NOW)[0].at.toISOString()).toBe('2026-12-22T21:00:00.000Z')
    // Vence hoje e a hora já passou: não há o que agendar.
    expect(planReminders([due('2026-12-22')], at(0, 9), NOW)).toEqual([])
  })

  it('vencimentos diferentes no mesmo aviso mostram o último dia', () => {
    const [r, ...rest] = planReminders([due('2026-12-24'), due('2026-12-23')], at(5, 18), NOW)
    expect(rest).toEqual([])
    expect(r.body).toBe('Você tem 2 contas para pagar até 24/12.')
  })

  it('ignora atrasadas, sem data, já pagas e o que não é conta', () => {
    const dues = [due('2026-12-10'), due(null), due('2026-12-28', { amount_cents: 0 }), due('2026-12-28', { kind: 'goal' })]
    expect(planReminders(dues, at(1), NOW)).toEqual([])
  })

  it('nunca passa do limite do sistema, em ordem, com números únicos', () => {
    const dues = Array.from({ length: 90 }, (_, i) => due(`2027-0${1 + Math.floor(i / 28)}-${String((i % 28) + 1).padStart(2, '0')}`))
    const plan = planReminders(dues.reverse(), at(1), NOW)
    expect(plan).toHaveLength(MAX_REMINDERS)
    expect(new Set(plan.map((r) => r.id)).size).toBe(MAX_REMINDERS)
    expect([...plan].sort((a, b) => a.at.getTime() - b.at.getTime())).toEqual(plan)
  })
})
