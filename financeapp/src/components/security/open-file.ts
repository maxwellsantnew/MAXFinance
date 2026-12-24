/** Transforma o arquivo escolhido pela pessoa em dados válidos do app. */
import { AppError } from '@/lib/errors'
import { convertOnlineExport } from '@/lib/engine/importers'
import { validateImported, type VaultData } from '@/lib/engine/schema'
import { looksLikeBackup, openBackup } from '@/lib/vault/backup'
import { isVaultError, VaultError } from '@/lib/vault/errors'

export type RecognizedFile = { kind: 'backup' } | { kind: 'online'; data: VaultData }

/** Cópia de segurança ou "Baixar meus dados" do site antigo? Qualquer outra coisa é recusada. */
export function recognizeFile(text: string): RecognizedFile {
  if (looksLikeBackup(text)) return { kind: 'backup' }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new VaultError('invalid_file', 'Este arquivo não é do MAXFinance. Escolha outro.')
  }
  return { kind: 'online', data: convertOnlineExport(json) }
}

export interface OpenedCopy {
  data: VaultData
  created_at: string
  digest: string
}

/** Abre a cópia com a senha e confere o conteúdo inteiro antes de aceitar. */
export async function openCopy(text: string, password: string): Promise<OpenedCopy> {
  const { data, created_at, digest } = await openBackup(text, password)
  try {
    return { data: validateImported(data), created_at, digest }
  } catch (e) {
    if (isVaultError(e)) throw e
    throw new AppError('validation', 'A senha está certa, mas o conteúdo desta cópia está com defeito. Tente uma cópia mais antiga.')
  }
}

/** Dados prontos para voltar ao cofre: a cópia usada já conta como conferida. */
export function restoredData(copy: OpenedCopy, now: Date = new Date()): VaultData {
  return {
    ...copy.data,
    backup: {
      created_at: copy.created_at, digest: copy.digest, verified_at: now.toISOString(), transactions: copy.data.transactions.length,
    },
  }
}

/** Troca todo o conteúdo do rascunho; nada do que havia antes sobra. */
export function replaceAll(draft: VaultData, next: VaultData) {
  for (const key of Object.keys(draft)) delete (draft as Record<string, unknown>)[key]
  Object.assign(draft, structuredClone(next))
}

export interface DataSummary {
  name: string | null
  accounts: number
  cards: number
  transactions: number
  fixed: number
  plans: number
  /** Datas do primeiro e do último lançamento. */
  first: string | null
  last: string | null
}

export function summarize(data: VaultData): DataSummary {
  let first: string | null = null
  let last: string | null = null
  for (const { occurred_on } of data.transactions) {
    if (!first || occurred_on < first) first = occurred_on
    if (!last || occurred_on > last) last = occurred_on
  }
  return {
    name: data.display_name, accounts: data.accounts.length, cards: data.credit_cards.length, transactions: data.transactions.length,
    fixed: data.recurring_bills.length + data.recurring_incomes.length, plans: data.goals.length + data.debts.length, first, last,
  }
}
