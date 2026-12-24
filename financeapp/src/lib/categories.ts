export const EXPENSE_CATEGORIES = [
  'alimentação', 'transporte', 'moradia', 'saúde', 'lazer', 'educação',
  'vestuário', 'investimento', 'cartão', 'dívidas', 'outros',
] as const

export const INCOME_CATEGORIES = ['receita', 'investimento', 'outros'] as const

export const BILL_CATEGORIES = ['moradia', 'saúde', 'educação', 'transporte', 'lazer', 'cartão', 'outros'] as const

/** Categorias de sistema: não aparecem para escolha manual. */
export const SYSTEM_CATEGORIES = ['ajuste', 'transferência', 'fatura'] as const

export const ALL_CATEGORIES = [
  'alimentação', 'transporte', 'moradia', 'saúde', 'lazer', 'educação', 'vestuário',
  'investimento', 'receita', 'cartão', 'dívidas', 'outros', 'ajuste', 'transferência', 'fatura',
] as const

export type Category = (typeof ALL_CATEGORIES)[number]

export const CATEGORY_COLORS: Record<Category, string> = {
  alimentação: '#f97316',
  transporte: '#3b82f6',
  moradia: '#8b5cf6',
  saúde: '#ec4899',
  lazer: '#14b8a6',
  educação: '#f59e0b',
  vestuário: '#6366f1',
  investimento: '#22c55e',
  receita: '#10b981',
  cartão: '#ef4444',
  dívidas: '#a16207',
  outros: '#94a3b8',
  ajuste: '#64748b',
  transferência: '#0ea5e9',
  fatura: '#e11d48',
}

export const CATEGORY_ICONS: Record<Category, string> = {
  alimentação: '🍽️',
  transporte: '🚗',
  moradia: '🏠',
  saúde: '❤️',
  lazer: '🎮',
  educação: '📚',
  vestuário: '👕',
  investimento: '📈',
  receita: '💰',
  cartão: '💳',
  dívidas: '🧮',
  outros: '📦',
  ajuste: '⚖️',
  transferência: '🔁',
  fatura: '🧾',
}

export const PAYMENT_METHODS = ['pix', 'dinheiro', 'debito', 'credito', 'boleto', 'transferencia'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  debito: 'Débito',
  credito: 'Crédito',
  boleto: 'Boleto',
  transferencia: 'Transferência',
}

export const PAYMENT_METHOD_COLORS: Record<PaymentMethod, string> = {
  pix: '#3b82f6',
  dinheiro: '#10b981',
  debito: '#8b5cf6',
  credito: '#ef4444',
  boleto: '#f59e0b',
  transferencia: '#0ea5e9',
}

export const ACCOUNT_TYPES = ['corrente', 'poupanca', 'investimento', 'carteira'] as const
export type AccountType = (typeof ACCOUNT_TYPES)[number]

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  corrente: 'Conta corrente',
  poupanca: 'Poupança',
  investimento: 'Investimento',
  carteira: 'Carteira',
}

export const INSTITUTIONS: Record<string, { label: string; icon: string }> = {
  nubank: { label: 'Nubank', icon: '💜' },
  itau: { label: 'Itaú', icon: '🧡' },
  bradesco: { label: 'Bradesco', icon: '❤️' },
  bb: { label: 'Banco do Brasil', icon: '💛' },
  caixa: { label: 'Caixa', icon: '💙' },
  inter: { label: 'Inter', icon: '🟠' },
  c6: { label: 'C6 Bank', icon: '⚫' },
  santander: { label: 'Santander', icon: '🔴' },
  xp: { label: 'XP', icon: '🟢' },
  carteira: { label: 'Carteira', icon: '👛' },
  outros: { label: 'Outro', icon: '🏦' },
}

export function institutionIcon(key: string | null | undefined): string {
  return (key && INSTITUTIONS[key]?.icon) || '🏦'
}
