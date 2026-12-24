/** Saldo digitado. O teclado de números do iPhone não tem o sinal de menos: por isso ele fica fora do texto. */
import { parseBRL } from '@/lib/money'

export interface SignedAmount { text: string; negative: boolean }

/** Em branco vale zero. `null` quando o texto não é um valor. */
export function signedCents({ text, negative }: SignedAmount): number | null {
  const cents = text.trim() === '' ? 0 : parseBRL(text)
  return cents === null || !negative || cents === 0 ? cents : -cents
}
