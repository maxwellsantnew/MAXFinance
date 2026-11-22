/**
 * Esquemas zod usados no cliente (formulários) E no servidor (API).
 * O servidor sempre valida de novo: nada que vem do navegador é confiável.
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

// Autenticação e perfil ------------------------------------------------------------
export const emailSchema = z.email('E-mail inválido').max(254)

export const passwordSchema = z
  .string()
  .min(8, 'A senha precisa ter pelo menos 8 caracteres')
  .max(72, 'A senha pode ter no máximo 72 caracteres')
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Use letras e números na senha')

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Informe a senha').max(72),
})

export const signupSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  acceptTerms: z.literal(true, 'Você precisa aceitar os Termos e a Política de Privacidade'),
})

export const profileUpdateSchema = z.object({
  display_name: nameSchema.optional(),
})

export const totpCodeSchema = z.string().regex(/^\d{6}$/, 'O código tem 6 números')
