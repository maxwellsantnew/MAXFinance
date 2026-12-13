import { describe, expect, it } from 'vitest'
import { contextText, prepareMessages } from '@/pages/api/ai-chat'

describe('FinBot: mensagens enviadas à IA', () => {
  it('descarta a saudação inicial e mantém a conversa a partir do usuário', () => {
    const out = prepareMessages([
      { role: 'assistant', content: 'Oi!' },
      { role: 'user', content: 'Quanto gastei?' },
    ])
    expect(out).toEqual([{ role: 'user', content: 'Quanto gastei?' }])
  })

  it('guarda só as 20 últimas mensagens', () => {
    const many = Array.from({ length: 41 }, (_, i) => ({ role: i % 2 ? ('assistant' as const) : ('user' as const), content: `m${i}` }))
    const out = prepareMessages(many)
    expect(out.length).toBeLessThanOrEqual(20)
    expect(out[0].role).toBe('user')
    expect(out[out.length - 1].content).toBe('m40')
  })

  it('recusa conversa que não termina numa pergunta do usuário', () => {
    expect(() => prepareMessages([{ role: 'assistant', content: 'só eu' }])).toThrow()
  })

  it('recusa resumo financeiro grande demais', () => {
    expect(contextText({ saldo: 10 })).toContain('saldo')
    expect(() => contextText({ lixo: 'x'.repeat(5000) })).toThrow()
  })
})
