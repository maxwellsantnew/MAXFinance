import type { NextApiRequest, NextApiResponse } from 'next'
import Anthropic from '@anthropic-ai/sdk'

const API_TIMEOUT_MS = 25_000
const DEFAULT_MODEL = 'claude-haiku-5-5'

export const config = { maxDuration: 30 }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ reply: 'Método não permitido.' })
  }

  const { messages, financialContext } = req.body ?? {}

  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(503).json({ reply: 'O assistente não está disponível no momento.' })
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ reply: 'Envie ao menos uma mensagem para o FinBot.' })
  }

  const systemPrompt = `Você é o FinBot, assistente financeiro pessoal do app FinanceAI.
Você ajuda brasileiros a controlar melhor seus gastos, economizar e tomar decisões financeiras mais conscientes.

CONTEXTO FINANCEIRO ATUAL DO USUÁRIO:
${JSON.stringify(financialContext, null, 2)}

Responda em português do Brasil, de forma clara, curta (no máximo 3 parágrafos) e encorajadora, com emojis quando fizer sentido.`

  try {
    const client = new Anthropic({ timeout: API_TIMEOUT_MS, maxRetries: 1 })
    const response = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
      max_tokens: 4096,
      output_config: { effort: 'low' },
      system: systemPrompt,
      messages,
    })

    if (response.stop_reason === 'refusal') {
      return res.json({ reply: 'Desculpe, não posso ajudar com esse pedido. Tente perguntar de outro jeito.' })
    }

    const text = response.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('')
      .trim()

    return res.json({ reply: text || 'Desculpe, não consegui processar sua pergunta.' })
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionTimeoutError) {
      return res.status(504).json({ reply: 'O assistente demorou para responder. Tente novamente.' })
    }
    if (error instanceof Anthropic.RateLimitError) {
      return res.status(429).json({ reply: 'Muitas perguntas ao mesmo tempo. Aguarde um pouco e tente de novo.' })
    }
    return res.status(502).json({ reply: 'Erro ao conectar com o assistente. Tente novamente.' })
  }
}
