/** Nome da biometria para usar no meio de uma frase: "Abrir com Face ID", "Abrir com biometria". */
export function biometricName(label: string | null): string {
  if (!label || label.startsWith('Biometria')) return 'biometria'
  return /ID\b/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1)
}
