/** Erros do cofre. `code` é estável; `message` já é o texto mostrado para a pessoa. */
export type VaultErrorCode =
  | 'unsupported'
  | 'wrong_pin'
  | 'wrong_code'
  | 'wrong_password'
  | 'locked_out'
  | 'locked'
  | 'damaged'
  | 'device_key_missing'
  | 'write_failed'
  | 'conflict'
  | 'biometric_failed'
  | 'biometric_cancelled'
  | 'invalid_file'
  | 'invalid_pin'
  | 'newer_version'
  | 'unreadable'

const MESSAGES: Record<VaultErrorCode, string> = {
  unsupported: 'Este navegador não tem os recursos de segurança que o app precisa. Atualize o sistema e tente de novo.',
  wrong_pin: 'PIN incorreto.',
  wrong_code: 'Código de recuperação incorreto.',
  wrong_password: 'Senha incorreta ou arquivo alterado.',
  locked_out: 'Muitas tentativas. Aguarde para tentar de novo.',
  locked: 'O app está bloqueado. Desbloqueie para continuar.',
  damaged: 'Não foi possível ler os dados guardados neste aparelho.',
  device_key_missing: 'A chave deste aparelho não foi encontrada. Use o código de recuperação ou uma cópia de segurança.',
  write_failed: 'Não foi possível salvar. Verifique se há espaço livre no aparelho e tente de novo.',
  conflict: 'Os dados mudaram em outra janela. Tente de novo.',
  biometric_failed: 'Não foi possível usar a biometria. Use o PIN.',
  biometric_cancelled: 'Biometria cancelada.',
  invalid_file: 'Este arquivo não é uma cópia de segurança do MAXFinance.',
  newer_version: 'Estes dados foram gravados por uma versão mais nova do app. Atualize o MAXFinance para abrir.',
  unreadable: 'Seus dados estão guardados e inteiros, mas esta versão do app não conseguiu ler. Atualize o MAXFinance e tente de novo.',
  invalid_pin: 'O PIN precisa ter de 6 a 12 números e não pode ser óbvio, como 123456 ou 000000.',
}

export class VaultError extends Error {
  constructor(
    public code: VaultErrorCode,
    message: string = MESSAGES[code],
    /** Só em `locked_out`: quanto falta para a próxima tentativa. */
    public retryAfterMs = 0,
  ) {
    super(message)
    this.name = 'VaultError'
  }
}

export const isVaultError = (e: unknown, code?: VaultErrorCode): e is VaultError =>
  e instanceof VaultError && (code === undefined || e.code === code)
