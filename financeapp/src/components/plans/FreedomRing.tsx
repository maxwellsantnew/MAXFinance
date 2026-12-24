/**
 * O anel da marca, que vai fechando conforme parcelas e dívidas acabam.
 * Fechado, aparece a fechadura no centro: é o mesmo desenho do ícone do app.
 */
export default function FreedomRing({ progress, size = 48 }: { progress: number; size?: number }) {
  const value = Math.min(1, Math.max(0, progress))
  const radius = 19
  const length = 2 * Math.PI * radius
  const closed = value >= 0.999
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className="freedom-ring" aria-hidden focusable="false">
      <circle cx="24" cy="24" r={radius} className="ring-track" />
      {value > 0 && (
        <circle cx="24" cy="24" r={radius} className="ring-value" strokeDasharray={closed ? undefined : `${value * length} ${length}`} transform="rotate(-90 24 24)" />
      )}
      <path d="M24 17.4a4 4 0 0 1 2.1 7.4l1.5 6.3h-7.2l1.5-6.3a4 4 0 0 1 2.1-7.4Z" className={closed ? 'ring-key ring-key-on' : 'ring-key'} />
    </svg>
  )
}
