import { describe, expect, it } from 'vitest'
import { addFirstIncome, buildFirstData, needsReceivedAnswer, type IncomeAnswer } from '@/components/gate/first-data'
import { isRealSafari } from '@/components/gate/ios-browser'
import { backupInfo, backupReminder, formatMoment } from '@/components/security/backup-status'
import { biometricName } from '@/components/security/biometric-name'
import { openCopy, recognizeFile, replaceAll, restoredData, summarize } from '@/components/security/open-file'
import { formatWait, pinProblem, spokenWait } from '@/components/security/pin-problem'
import { createTransaction } from '../engine/ledger'
import { freeUntilPayday } from '../engine/planning'
import { emptyData, type VaultData } from '../engine/schema'
import { AppError } from '../errors'
import { createBackup } from '../vault/backup'
import { isAcceptablePin } from '../vault/pin'

const TODAY = '2026-12-10'
const KDF = { alg: 'argon2id' as const, m: 64, t: 1, p: 1 }
const PASSWORD = 'cavalo-azul-42-lua'
const account = { institution: 'nubank', name: 'Nubank', balance: '1.250,40', negative: false }
const income: IncomeAnswer = { name: 'Salário', amount: '2.800', day: '5', alreadyReceived: true }
const fields = (run: () => unknown) => { try { run(); return null } catch (e) { return e instanceof AppError ? Object.keys(e.fields ?? {}) : String(e) } }

function filled(): VaultData {
  const d = buildFirstData('Ana', account, null, TODAY)
  createTransaction(d, { type: 'expense', amount_cents: 1000, description: 'Pão', category: 'alimentação', occurred_on: TODAY, account_id: d.accounts[0].id })
  return d
}

describe('motivo do PIN recusado', () => {
  it('sempre concorda com a regra do cofre', () => {
    const pins = ['000000', '123456', '987654', '890123', '121212', '123123', '482482', '12345', '1234567890123', '48291a', '482915', '730164', '112233']
    for (let i = 0; i < 500; i++) pins.push(String(Math.floor(Math.random() * 1e6)).padStart(6, '0'))
    for (const pin of pins) expect(pinProblem(pin) === null, pin).toBe(isAcceptablePin(pin))
  })
  it('mostra a espera', () => {
    expect([formatWait(28_000), formatWait(60_000), formatWait(3_599_100), formatWait(100)]).toEqual(['0:28', '1:00', '60:00', '0:01'])
    expect([spokenWait(30_000), spokenWait(60_000), spokenWait(299_000)]).toEqual(['30 segundos', '1 minuto', '5 minutos'])
  })
})

describe('primeiros dados', () => {
  it('monta conta, nome e saldo, inclusive negativo e em branco', () => {
    const d = buildFirstData('  Ana ', account, null, TODAY)
    expect(d).toMatchObject({ display_name: 'Ana', recurring_incomes: [], accounts: [{ name: 'Nubank', type: 'corrente', opening_balance_cents: 125_040, opening_date: TODAY }] })
    expect(buildFirstData('', { ...account, negative: true }, null, TODAY)).toMatchObject({ display_name: null, accounts: [{ opening_balance_cents: -125_040 }] })
    expect(buildFirstData('', { ...account, institution: 'carteira', balance: '' }, null, TODAY).accounts[0]).toMatchObject({ type: 'carteira', opening_balance_cents: 0 })
  })
  it('aponta o campo com problema', () => {
    expect(fields(() => buildFirstData('', { ...account, name: ' ' }, null, TODAY))).toEqual(['name'])
    expect(fields(() => buildFirstData('', { ...account, balance: '1,2,3' }, null, TODAY))).toEqual(['opening_balance_cents'])
    expect(fields(() => buildFirstData('', account, { ...income, amount: '', day: '40' }, TODAY))).toEqual(['amount_cents', 'day'])
  })
  it('salário que já caiu não é contado duas vezes', () => {
    expect(needsReceivedAnswer('5', TODAY)).toBe(true)
    expect(needsReceivedAnswer('10', TODAY)).toBe(true)
    expect(needsReceivedAnswer('20', TODAY)).toBe(false)
    const received = buildFirstData('', account, income, TODAY)
    expect(received.recurring_incomes[0].start_month).toBe('2027-01')
    expect(freeUntilPayday(received, TODAY)).toMatchObject({ payday: '2027-01-05', payday_assumed: false, unconfirmed_incomes: [] })
    const late = buildFirstData('', account, { ...income, alreadyReceived: false }, TODAY)
    expect(freeUntilPayday(late, TODAY).unconfirmed_incomes).toHaveLength(1)
    // Dia que ainda não chegou: a resposta antiga não vale.
    const d = buildFirstData('', account, null, TODAY)
    expect(addFirstIncome(d, { ...income, day: '20' }, d.accounts[0].id, TODAY).start_month).toBe('2026-12')
  })
})

describe('situação da cópia', () => {
  const at = (day: string) => new Date(`${day}T12:00:00Z`)
  const withBackup = (made: string, verified: boolean) => {
    const d = filled()
    d.created_at = d.accounts[0].created_at = d.transactions[0].created_at = '2026-01-01T00:00:00Z'
    d.backup = { created_at: at(made).toISOString(), digest: 'x', verified_at: verified ? at(made).toISOString() : null, transactions: 1 }
    return d
  }
  it('passa por nunca feita, não conferida, em dia e velha', () => {
    expect(backupInfo(filled()).state).toBe('none')
    expect(backupInfo(withBackup('2026-12-01', false), at('2026-12-02')).state).toBe('unverified')
    expect(backupInfo(withBackup('2026-12-01', true), at('2026-12-31'))).toMatchObject({ state: 'verified', days: 30 })
    expect(backupInfo(withBackup('2026-12-01', true), at('2027-01-01'))).toMatchObject({ state: 'old', expired: true })
    const changed = withBackup('2026-12-01', true)
    changed.transactions[0].created_at = '2026-12-02T00:00:00Z'
    expect(backupInfo(changed, at('2026-12-03'))).toMatchObject({ state: 'old', expired: false, added: 1 })
    // Um lançamento novo muda o estado, mas não vira cobrança na tela inicial.
    expect(backupReminder(changed, at('2026-12-03'))).toBeNull()
  })
  it('lembra só quando faz sentido', () => {
    const fresh = filled()
    expect(backupReminder(fresh)).toBeNull()
    expect(backupReminder(fresh, new Date(Date.now() + 4 * 86_400_000))).toBe('none')
    expect(backupReminder(withBackup('2026-12-01', false), at('2026-12-01'))).toBeNull()
    expect(backupReminder(withBackup('2026-12-01', false), at('2026-12-02'))).toBe('unverified')
    const old = withBackup('2026-10-01', true)
    expect(backupReminder(old, at('2026-12-02'))).toBe('old')
    old.settings.backup_reminder_days = 0
    expect(backupReminder(old, at('2026-12-02'))).toBeNull()
  })
  it('mostra a hora de São Paulo e o ano só quando muda', () => {
    expect(formatMoment('2026-12-22T01:30:00Z', at('2026-12-22'))).toBe('21/12 às 22:30')
    expect(formatMoment('2025-12-22T15:00:00Z', at('2026-12-22'))).toBe('22/12/2025 às 12:00')
    expect(formatMoment('lixo')).toBe('data desconhecida')
  })
})

describe('arquivo escolhido', () => {
  it('abre a cópia, conta o que há nela e já deixa como conferida', async () => {
    const data = filled()
    const { text, digest } = await createBackup(data, PASSWORD, { kdf: KDF })
    expect(recognizeFile(text)).toEqual({ kind: 'backup' })
    const copy = await openCopy(text, PASSWORD)
    expect(copy.digest).toBe(digest)
    expect(summarize(copy.data)).toMatchObject({ name: 'Ana', accounts: 1, transactions: 1, first: TODAY, last: TODAY })
    expect(restoredData(copy).backup).toMatchObject({ digest, transactions: 1, verified_at: expect.any(String) })
    await expect(openCopy(text, 'outra-senha-qualquer')).rejects.toThrow('Senha incorreta')
  })
  it('recusa conteúdo quebrado mesmo com a senha certa', async () => {
    const data = filled()
    data.transactions[0].account_id = 'nao-existe'
    const { text } = await createBackup(data, PASSWORD, { kdf: KDF })
    await expect(openCopy(text, PASSWORD)).rejects.toThrow('com defeito')
  })
  it('recusa arquivos de fora com mensagem clara', () => {
    expect(() => recognizeFile('oi')).toThrow('não é do MAXFinance')
    expect(() => recognizeFile('{"a":1}')).toThrow('Baixar meus dados')
  })
  it('trocar os dados não deixa nada do que havia antes', () => {
    const draft = { ...filled(), sobra: 1 } as unknown as VaultData
    const next = emptyData()
    replaceAll(draft, next)
    expect(draft).toEqual(next)
    draft.accounts.push({} as never)
    expect(next.accounts).toHaveLength(0)
  })
})

describe('nomes e navegador', () => {
  it('biometria no meio da frase', () => {
    expect([null, 'Biometria do aparelho', 'Face ID', 'Digital', 'Face ID ou Touch ID'].map(biometricName))
      .toEqual(['biometria', 'biometria', 'Face ID', 'digital', 'Face ID ou Touch ID'])
  })
  it('reconhece o Safari de verdade', () => {
    const base = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
    expect(isRealSafari(`${base} Version/26.0 Mobile/15E148 Safari/604.1`)).toBe(true)
    expect(isRealSafari('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15')).toBe(true)
    expect(isRealSafari(`${base} CriOS/140.0 Mobile/15E148 Safari/604.1`)).toBe(false)
    expect(isRealSafari(`${base} Mobile/15E148 Instagram 390.0`)).toBe(false)
    expect(isRealSafari(`${base} Mobile/15E148`)).toBe(false)
  })
})
