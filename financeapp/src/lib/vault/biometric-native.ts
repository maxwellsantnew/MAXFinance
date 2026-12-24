/** Biometria no app Android/iOS. Importado só dentro do app. */
import { AccessControl, BiometricAuthError, BiometryType, NativeBiometric } from '@capgo/capacitor-native-biometric'
import type { BiometricMeta, BiometricProvider } from './biometric'
import { fromBase64, randomBytes, toBase64 } from './bytes'
import { VaultError } from './errors'

const KEY = 'maxfinance.cofre.biometria'

const LABELS: Partial<Record<BiometryType, string>> = {
  [BiometryType.FACE_ID]: 'Face ID',
  [BiometryType.TOUCH_ID]: 'Touch ID',
  [BiometryType.FINGERPRINT]: 'Digital',
  [BiometryType.FACE_AUTHENTICATION]: 'Reconhecimento facial',
}

const asBiometricError = (e: unknown): VaultError => {
  const code = Number((e as { code?: string | number } | null)?.code)
  const cancelled = [BiometricAuthError.USER_CANCEL, BiometricAuthError.SYSTEM_CANCEL, BiometricAuthError.APP_CANCEL, BiometricAuthError.USER_FALLBACK]
  if (cancelled.includes(code)) return new VaultError('biometric_cancelled')
  if (code === BiometricAuthError.NO_PROTECTED_CREDENTIALS_FOUND) {
    return new VaultError('biometric_failed', 'A biometria deste aparelho mudou. Entre com o PIN e ative de novo.')
  }
  return new VaultError('biometric_failed')
}

export class NativeBiometricProvider implements BiometricProvider {
  async label() {
    try {
      const r = await NativeBiometric.isAvailable({ useFallback: false })
      // Só biometria forte consegue proteger uma chave no Keystore/Keychain.
      if (!r.isAvailable || !r.strongBiometryIsAvailable) return null
      return LABELS[r.biometryType] ?? 'Biometria'
    } catch {
      return null
    }
  }

  async enroll() {
    const secret = randomBytes(32)
    try {
      await NativeBiometric.setData({
        key: KEY,
        value: toBase64(secret),
        accessControl: AccessControl.BIOMETRY_CURRENT_SET,
        title: 'Ativar biometria',
        negativeButtonText: 'Cancelar',
      })
    } catch (e) {
      throw asBiometricError(e)
    }
    return { secret, meta: { kind: 'native', id: KEY } as BiometricMeta }
  }

  async release(meta: BiometricMeta) {
    if (meta.kind !== 'native') throw new VaultError('biometric_failed')
    try {
      const { value } = await NativeBiometric.getSecureData({
        key: meta.id,
        reason: 'Abrir seu cofre',
        title: 'Abrir o MAXFinance',
        negativeButtonText: 'Usar PIN',
        fallbackTitle: '',
      })
      return fromBase64(value)
    } catch (e) {
      throw asBiometricError(e)
    }
  }

  async forget(meta: BiometricMeta) {
    if (meta.kind === 'native') await NativeBiometric.deleteData({ key: meta.id }).catch(() => {})
  }
}
