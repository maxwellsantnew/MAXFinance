/**
 * Dados de exemplo para desenvolver e tirar capturas de tela.
 * Carregado apenas em desenvolvimento (ver Gate.tsx): não vai para o app publicado.
 */
import { addMonths, currentMonthKey, monthStart, addDays, todayLocal } from './dates'
import * as ledger from './engine/ledger'
import * as planning from './engine/planning'
import { emptyData, type VaultData } from './engine/schema'
import { getVault } from './vault/client'

export function demoData(today = todayLocal()): VaultData {
  const d = emptyData()
  const month = currentMonthKey()
  const start = addMonths(month, -3)
  const opening_date = monthStart(start)
  d.display_name = 'Ana'
  const bank = ledger.createAccount(d, { name: 'Conta principal', institution: 'outros', type: 'corrente', opening_balance_cents: 0, opening_date })
  const savings = ledger.createAccount(d, { name: 'Reserva', institution: 'outros', type: 'poupanca', opening_balance_cents: 320_000, opening_date })
  const card = ledger.createCard(d, { name: 'Cartão', limit_cents: 500_000, closing_day: 25, due_day: 5, payment_account_id: bank.id })
  ledger.createIncome(d, { name: 'Salário', amount_cents: 300_000, day: 5, account_id: bank.id, start_month: start })
  ledger.createBill(d, { name: 'Aluguel', amount_cents: 130_000, due_day: 10, category: 'moradia', account_id: bank.id, start_month: start })
  ledger.createBill(d, { name: 'Internet', amount_cents: 9_990, due_day: 28, category: 'moradia', account_id: bank.id, start_month: start })
  ledger.createBill(d, { name: 'Curso de inglês', amount_cents: 18_000, due_day: 29, category: 'educação', start_month: start, end_month: addMonths(month, 4) })
  for (let i = 0; i <= 3; i++) {
    const m = addMonths(start, i)
    ledger.ensureMonth(d, m)
    for (const o of d.bill_occurrences.filter((x) => x.month === m && x.due_on <= today))
      ledger.billAction(d, o.id, 'pay', { paid_on: o.due_on, account_id: bank.id })
    for (const o of d.income_occurrences.filter((x) => x.month === m && x.expected_on <= today))
      ledger.incomeAction(d, o.id, 'receive', { received_on: o.expected_on, account_id: bank.id })
  }
  const spending: Array<[string, string, number, number]> = [
    ['Mercado', 'alimentação', 28_450, 2], ['Ônibus', 'transporte', 4_800, 3], ['Farmácia', 'saúde', 6_290, 6], ['Pizza com amigos', 'lazer', 7_350, 9],
    ['Mercado', 'alimentação', 31_220, 16], ['Combustível', 'transporte', 15_000, 20], ['Livro de Java', 'educação', 8_990, 24], ['Mercado', 'alimentação', 26_780, 34],
    ['Tênis', 'vestuário', 22_900, 38], ['Cinema', 'lazer', 5_600, 45], ['Mercado', 'alimentação', 29_310, 52], ['Dentista', 'saúde', 18_000, 60],
  ]
  for (const [description, category, amount_cents, ago] of spending) {
    ledger.createTransaction(d, {
      type: 'expense', amount_cents, description, category, occurred_on: addDays(today, -ago), payment_method: 'pix',
      ...(ago % 2 ? { card_id: card.id } : { account_id: bank.id }),
    })
  }
  ledger.createTransaction(d, { type: 'transfer', amount_cents: 30_000, occurred_on: addDays(today, -12), account_id: bank.id, transfer_account_id: savings.id })
  ledger.createInstallments(d, { card_id: card.id, description: 'Notebook', category: 'educação', total_cents: 289_900, installments: 10, first_number: 4, occurred_on: addDays(today, -30) })
  ledger.createInstallments(d, { card_id: card.id, description: 'Geladeira', category: 'moradia', total_cents: 219_000, installments: 6, first_number: 4, occurred_on: addDays(today, -15) })
  for (const i of ledger.listCards(d, today)[0].invoices.filter((x) => x.due_on <= today && x.remaining_cents > 0))
    ledger.payInvoice(d, card.id, { account_id: bank.id, invoice_month: i.invoice_month, amount_cents: i.remaining_cents, paid_on: i.due_on })
  planning.createDebt(d, { name: 'Empréstimo pessoal', kind: 'emprestimo', balance_cents: 240_000, monthly_rate_bp: 290, payment_cents: 38_000, due_day: 27, account_id: bank.id, start_month: month })
  const goal = planning.createGoal(d, { name: 'Viagem para a praia', icon: '🏖️', target_cents: 250_000, monthly_cents: 20_000, account_id: savings.id })
  planning.addGoalEntry(d, goal.id, { amount_cents: 90_000, occurred_on: addDays(today, -40) })
  planning.setLimit(d, { category: 'alimentação', amount_cents: 80_000 })
  planning.setLimit(d, { category: 'lazer', amount_cents: 9_000 })
  return d
}

export function exposeDemo() {
  Object.assign(window, {
    __demo: async () => {
      const vault = getVault()
      if (vault.getState().status === 'empty') await vault.create(demoData())
      return vault.getState().status
    },
  })
}
