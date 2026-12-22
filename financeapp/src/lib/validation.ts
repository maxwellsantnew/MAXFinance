/**
 * Esquemas zod dos formulários. O motor (src/lib/engine) valida de novo antes de
 * gravar, então nenhuma tela consegue salvar um dado inválido.
 */
import { z } from 'zod'
import {
  ACCOUNT_TYPES, ALL_CATEGORIES, BILL_CATEGORIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES,
  PAYMENT_METHODS,
} from './categories'
import { isValidISODate, isValidMonthKey } from './dates'
import { MAX_AMOUNT_CENTS } from './money'

export const idSchema = z.guid('Identificador inválido')
export const isoDateSchema = z.string().refine(isValidISODate, 'Data inválida')
export const monthKeySchema = z.string().refine(isValidMonthKey, 'Mês inválido')

export const amountCentsSchema = z
  .number('Informe um valor válido')
  .int('Valor inválido')
  .positive('O valor deve ser maior que zero')
  .max(MAX_AMOUNT_CENTS, 'O valor máximo é R$ 10.000.000,00')

export const dayOfMonthSchema = z
  .number('Informe um dia entre 1 e 31')
  .int('Informe um dia entre 1 e 31')
  .min(1, 'Informe um dia entre 1 e 31')
  .max(31, 'Informe um dia entre 1 e 31')

const nameSchema = z.string().trim().min(1, 'Informe um nome').max(60, 'Use no máximo 60 caracteres')
const descriptionSchema = z.string().trim().max(120, 'Use no máximo 120 caracteres')
const optionalId = idSchema.nullable().optional()

// Contas ---------------------------------------------------------------------------
export const accountCreateSchema = z.object({
  name: nameSchema,
  institution: z.string().trim().max(30).nullable().optional(),
  type: z.enum(ACCOUNT_TYPES),
  opening_balance_cents: z
    .number('Informe o saldo')
    .int()
    .min(-MAX_AMOUNT_CENTS, 'Saldo fora do limite')
    .max(100 * MAX_AMOUNT_CENTS, 'Saldo fora do limite'),
  opening_date: isoDateSchema,
})
export const accountUpdateSchema = accountCreateSchema
  .pick({ name: true, institution: true, type: true })
  .partial()
  .extend({ archived: z.boolean().optional() })

/** Ajuste de saldo: informa o saldo correto e o servidor lança a diferença. */
export const balanceAdjustmentSchema = z.object({
  target_balance_cents: z.number('Informe o saldo').int().min(-MAX_AMOUNT_CENTS).max(100 * MAX_AMOUNT_CENTS),
  occurred_on: isoDateSchema,
})

// Cartões --------------------------------------------------------------------------
export const cardCreateSchema = z.object({
  name: nameSchema,
  limit_cents: z.number('Informe o limite').int().min(0, 'Limite inválido').max(MAX_AMOUNT_CENTS, 'Limite máximo: R$ 10.000.000,00'),
  closing_day: dayOfMonthSchema,
  due_day: dayOfMonthSchema,
  payment_account_id: optionalId,
})
export const cardUpdateSchema = cardCreateSchema.partial().extend({ archived: z.boolean().optional() })

export const invoicePaymentSchema = z.object({
  invoice_month: monthKeySchema,
  account_id: idSchema,
  amount_cents: amountCentsSchema,
  paid_on: isoDateSchema,
})

// Transações -----------------------------------------------------------------------
export const TRANSACTION_TYPES = ['expense', 'income', 'transfer'] as const

const transactionBaseSchema = z.object({
  type: z.enum(TRANSACTION_TYPES),
  amount_cents: amountCentsSchema,
  description: descriptionSchema.optional().default(''),
  category: z.enum(ALL_CATEGORIES).optional(),
  occurred_on: isoDateSchema,
  account_id: optionalId,
  card_id: optionalId,
  transfer_account_id: optionalId,
  /** Só para transferência para cartão: qual fatura está sendo paga. */
  invoice_month: monthKeySchema.nullable().optional(),
  payment_method: z.enum(PAYMENT_METHODS).nullable().optional(),
})

type TransactionShape = z.infer<typeof transactionBaseSchema>

function refineTransaction(v: TransactionShape, ctx: z.RefinementCtx) {
  const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })

  if (v.type === 'transfer') {
    if (!v.account_id) issue('account_id', 'Escolha a conta de origem')
    if (!v.transfer_account_id === !v.card_id) issue('transfer_account_id', 'Escolha a conta ou o cartão de destino')
    if (v.transfer_account_id && v.transfer_account_id === v.account_id)
      issue('transfer_account_id', 'Origem e destino precisam ser diferentes')
    if (v.card_id && !v.invoice_month) issue('invoice_month', 'Escolha a fatura')
    return
  }

  if (!v.account_id === !v.card_id) issue('account_id', 'Escolha uma conta ou um cartão')
  if (v.transfer_account_id) issue('transfer_account_id', 'Só transferências têm destino')
  if (!v.description || v.description.length === 0) issue('description', 'Informe uma descrição')

  const allowed: readonly string[] =
    v.type === 'expense' ? [...EXPENSE_CATEGORIES, 'ajuste'] : [...INCOME_CATEGORIES, 'ajuste']
  if (!v.category) issue('category', 'Escolha uma categoria')
  else if (!allowed.includes(v.category)) issue('category', 'Categoria inválida para este tipo')
  if (v.category === 'ajuste' && !v.account_id) issue('account_id', 'Ajuste de saldo só em conta')
}

export const transactionCreateSchema = transactionBaseSchema.superRefine(refineTransaction)
export type TransactionCreateInput = z.infer<typeof transactionCreateSchema>

export const transactionListQuerySchema = z.object({
  mes: monthKeySchema,
  /** Com card_id: lista as compras de uma fatura (por competência) em vez do mês. */
  fatura: monthKeySchema.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  q: z.string().trim().max(60).optional(),
  type: z.enum(TRANSACTION_TYPES).optional(),
  category: z.enum(ALL_CATEGORIES).optional(),
  account_id: idSchema.optional(),
  card_id: idSchema.optional(),
})

// Contas fixas e rendas fixas ------------------------------------------------------
export const recurringBillCreateSchema = z
  .object({
    name: nameSchema,
    amount_cents: amountCentsSchema,
    due_day: dayOfMonthSchema,
    category: z.enum([...new Set([...BILL_CATEGORIES, ...EXPENSE_CATEGORIES])] as [string, ...string[]]),
    account_id: optionalId,
    start_month: monthKeySchema,
    end_month: monthKeySchema.nullable().optional(),
  })
  .refine((v) => !v.end_month || v.end_month >= v.start_month, {
    path: ['end_month'],
    message: 'O mês final precisa ser depois do inicial',
  })
export const recurringBillUpdateSchema = z.object({
  name: nameSchema.optional(),
  amount_cents: amountCentsSchema.optional(),
  due_day: dayOfMonthSchema.optional(),
  category: z.enum([...new Set([...BILL_CATEGORIES, ...EXPENSE_CATEGORIES])] as [string, ...string[]]).optional(),
  account_id: optionalId,
  end_month: monthKeySchema.nullable().optional(),
  active: z.boolean().optional(),
})

export const recurringIncomeCreateSchema = z
  .object({
    name: nameSchema,
    amount_cents: amountCentsSchema,
    day: dayOfMonthSchema,
    account_id: optionalId,
    start_month: monthKeySchema,
    end_month: monthKeySchema.nullable().optional(),
  })
  .refine((v) => !v.end_month || v.end_month >= v.start_month, {
    path: ['end_month'],
    message: 'O mês final precisa ser depois do inicial',
  })
export const recurringIncomeUpdateSchema = z.object({
  name: nameSchema.optional(),
  amount_cents: amountCentsSchema.optional(),
  day: dayOfMonthSchema.optional(),
  account_id: optionalId,
  end_month: monthKeySchema.nullable().optional(),
  active: z.boolean().optional(),
})

export const payBillSchema = z
  .object({
    paid_on: isoDateSchema,
    account_id: optionalId,
    card_id: optionalId,
    amount_cents: amountCentsSchema.optional(),
    payment_method: z.enum(PAYMENT_METHODS).nullable().optional(),
  })
  .refine((v) => !v.account_id !== !v.card_id, { path: ['account_id'], message: 'Escolha uma conta ou um cartão' })

export const receiveIncomeSchema = z.object({
  received_on: isoDateSchema,
  account_id: idSchema,
  amount_cents: amountCentsSchema.optional(),
})

// Compras parceladas ---------------------------------------------------------------
export const MAX_INSTALLMENTS = 99

export const installmentCreateSchema = z
  .object({
    card_id: idSchema,
    description: descriptionSchema.min(1, 'Informe uma descrição'),
    category: z.enum(EXPENSE_CATEGORIES, 'Escolha uma categoria'),
    /** Valor TOTAL da compra, com juros se houver. */
    total_cents: amountCentsSchema,
    installments: z.number('Informe as parcelas').int().min(2, 'Use 2 parcelas ou mais').max(MAX_INSTALLMENTS, `No máximo ${MAX_INSTALLMENTS} parcelas`),
    /** Primeira parcela a lançar; maior que 1 em compras já em andamento. */
    first_number: z.number().int().min(1).default(1),
    /** Data da compra ou, em compra já em andamento, um dia dentro da fatura da próxima parcela. */
    occurred_on: isoDateSchema,
  })
  .refine((v) => v.first_number <= v.installments, { path: ['first_number'], message: 'A parcela atual não pode passar do total' })
export type InstallmentCreateInput = z.input<typeof installmentCreateSchema>

export const installmentUpdateSchema = z.object({
  description: descriptionSchema.min(1, 'Informe uma descrição').optional(),
  category: z.enum(EXPENSE_CATEGORIES).optional(),
})

// Dívidas --------------------------------------------------------------------------
export const DEBT_KINDS = ['emprestimo', 'financiamento', 'cartao', 'crediario', 'pessoa', 'outros'] as const

export const debtCreateSchema = z.object({
  name: nameSchema,
  kind: z.enum(DEBT_KINDS),
  balance_cents: z.number('Informe quanto falta pagar').int().positive('Informe quanto falta pagar').max(100 * MAX_AMOUNT_CENTS, 'Valor fora do limite'),
  /** Juros ao mês em centésimos de por cento (2,5% = 250). */
  monthly_rate_bp: z.number('Informe os juros').int().min(0, 'Juros inválidos').max(10_000, 'Juros de no máximo 100% ao mês'),
  payment_cents: amountCentsSchema,
  due_day: dayOfMonthSchema,
  account_id: optionalId,
  start_month: monthKeySchema,
})
export const debtUpdateSchema = debtCreateSchema.partial().extend({
  balance_cents: z.number().int().min(0).max(100 * MAX_AMOUNT_CENTS).optional(),
  archived: z.boolean().optional(),
})
export const debtPaymentSchema = z.object({
  /** Parcela de qual mês. Ignorado na amortização extra. */
  month: monthKeySchema,
  /** Pagamento a mais, fora da parcela: vai inteiro para o saldo devedor. */
  extra: z.boolean().default(false),
  paid_on: isoDateSchema,
  account_id: idSchema,
  amount_cents: amountCentsSchema.optional(),
})

// Metas e limites --------------------------------------------------------------------
export const goalCreateSchema = z.object({
  name: nameSchema,
  icon: z.string().max(8).default('🎯'),
  target_cents: amountCentsSchema,
  deadline: monthKeySchema.nullable().optional(),
  monthly_cents: z.number().int().min(0, 'Valor inválido').max(MAX_AMOUNT_CENTS).default(0),
  account_id: optionalId,
})
export const goalUpdateSchema = goalCreateSchema.partial().extend({ archived: z.boolean().optional() })
export const goalEntrySchema = z.object({
  amount_cents: z.number('Informe um valor').int().min(-MAX_AMOUNT_CENTS).max(MAX_AMOUNT_CENTS).refine((n) => n !== 0, 'Informe um valor'),
  occurred_on: isoDateSchema,
})

/** `null` tira o limite da categoria. */
export const limitSchema = z.object({ category: z.enum(EXPENSE_CATEGORIES), amount_cents: amountCentsSchema.nullable() })

// Perfil -----------------------------------------------------------------------------
export const profileUpdateSchema = z.object({
  display_name: z.string().trim().max(60, 'Use no máximo 60 caracteres'),
})
