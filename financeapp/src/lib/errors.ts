import { VaultError } from './vault/errors'

/** Erro de regra do app, com a mensagem já pronta para mostrar. */
export class AppError extends Error {
  constructor(
    public code: 'validation' | 'not_found' | 'in_use' | 'conflict',
    message: string,
    /** Mensagem por campo do formulário. */
    public fields?: Record<string, string>,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof AppError || err instanceof VaultError) return err.message
  return 'Algo deu errado. Tente novamente.'
}
