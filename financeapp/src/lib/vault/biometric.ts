/**
 * Face ID, Touch ID e digital.
 *
 * A biometria aqui não é só um "sim ou não" na tela: ela libera um segredo que
 * o sistema guarda, e sem esse segredo o cofre não abre.
 *
 *  - No app: segredo no Keychain/Keystore, liberado só pela biometria cadastrada
 *    hoje. Se alguém cadastrar outro rosto ou dedo, ele deixa de valer.
 *  - No navegador: chave de acesso (passkey) com a extensão PRF.
 *
 * O PIN continua existindo como alternativa.
 */
import { fromBase64, randomBytes, toBase64, type Bytes } from './bytes'
import { VaultError } from './errors'

export type BiometricMeta =
  | { kind: 'native'; id: string }
  | { kind: 'passkey'; credentialId: string; prfSalt: string }

export interface BiometricProvider {
  /** Nome para mostrar ("Face ID", "Digital"…) ou `null` se não houver. */
  label(): Promise<string | null>
  /** Mostra o pedido do sistema e devolve o segredo recém-criado. */
  enroll(): Promise<{ secret: Bytes; meta: BiometricMeta }>
  /** Mostra o pedido do sistema e devolve o segredo guardado. */
  release(meta: BiometricMeta): Promise<Bytes>
  forget(meta: BiometricMeta): Promise<void>
}

// Navegador: WebAuthn com PRF ---------------------------------------------------------
interface PrfResults { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } } }

const asBiometricError = (e: unknown): VaultError => {
  const name = (e as { name?: string } | null)?.name
  return new VaultError(name === 'NotAllowedError' || name === 'AbortError' ? 'biometric_cancelled' : 'biometric_failed')
}

export class PasskeyBiometric implements BiometricProvider {
  async label() {
    try {
      if (typeof PublicKeyCredential === 'undefined') return null
      if (!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) return null
      const caps = await (PublicKeyCredential as unknown as {
        getClientCapabilities?: () => Promise<Record<string, boolean>>
      }).getClientCapabilities?.()
      if (caps && caps['extension:prf'] === false) return null
      return /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? 'Face ID ou Touch ID' : 'Biometria do aparelho'
    } catch {
      return null
    }
  }

  async enroll() {
    const prfSalt = randomBytes(32)
    let credential: PublicKeyCredential | null
    try {
      credential = (await navigator.credentials.create({
        publicKey: {
          challenge: randomBytes(32),
          rp: { id: window.location.hostname, name: 'MAXFinance' },
          // Sem nome nem e-mail: identifica só o cofre deste aparelho.
          user: { id: randomBytes(16), name: 'cofre-deste-aparelho', displayName: 'Cofre do MAXFinance' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
          attestation: 'none',
          timeout: 60_000,
          extensions: { prf: { eval: { first: prfSalt } } } as AuthenticationExtensionsClientInputs,
        },
      })) as PublicKeyCredential | null
    } catch (e) {
      throw asBiometricError(e)
    }
    if (!credential) throw new VaultError('biometric_failed')
    const meta: BiometricMeta = {
      kind: 'passkey',
      credentialId: toBase64(new Uint8Array(credential.rawId)),
      prfSalt: toBase64(prfSalt),
    }
    const results = credential.getClientExtensionResults() as PrfResults
    if (results.prf?.enabled === false) {
      throw new VaultError('biometric_failed', 'Este aparelho ainda não permite usar a biometria para abrir o cofre. Continue com o PIN.')
    }
    const first = results.prf?.results?.first
    // Alguns sistemas só entregam o segredo no primeiro uso, não na criação.
    return { secret: first ? new Uint8Array(first) : await this.release(meta), meta }
  }

  async release(meta: BiometricMeta) {
    if (meta.kind !== 'passkey') throw new VaultError('biometric_failed')
    let assertion: PublicKeyCredential | null
    try {
      assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: randomBytes(32),
          rpId: window.location.hostname,
          allowCredentials: [{ type: 'public-key', id: fromBase64(meta.credentialId), transports: ['internal'] }],
          userVerification: 'required',
          timeout: 60_000,
          extensions: { prf: { eval: { first: fromBase64(meta.prfSalt) } } } as AuthenticationExtensionsClientInputs,
        },
      })) as PublicKeyCredential | null
    } catch (e) {
      throw asBiometricError(e)
    }
    const first = (assertion?.getClientExtensionResults() as PrfResults | undefined)?.prf?.results?.first
    if (!first || first.byteLength < 32) {
      throw new VaultError('biometric_failed', 'Este aparelho ainda não permite usar a biometria para abrir o cofre. Continue com o PIN.')
    }
    return new Uint8Array(first)
  }

  async forget() {
    // O navegador não deixa um site apagar a chave de acesso. Ela perde a função
    // porque o cofre deixa de aceitá-la.
  }
}
