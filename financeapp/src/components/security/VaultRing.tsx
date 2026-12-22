interface Props {
  size?: number
  /** Quanto do anel está fechado, de 0 a 1. */
  value?: number
  spinning?: boolean
}

const RADIUS = 48
const LENGTH = 2 * Math.PI * RADIUS

/** O anel da marca como indicador: vai fechando conforme a pessoa avança e gira enquanto o cofre trabalha. */
export default function VaultRing({ size = 44, value = 1, spinning = false }: Props) {
  const filled = spinning ? 0.3 : Math.min(1, Math.max(0, value))
  return (
    <span className="sec-ring" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 120 120" className={spinning ? 'sec-ring-spin' : undefined}>
        <circle cx="60" cy="60" r={RADIUS} fill="none" stroke="var(--border)" strokeWidth="18" />
        <circle
          className="sec-ring-arc" cx="60" cy="60" r={RADIUS} fill="none" stroke="var(--accent-solid)" strokeWidth="18"
          strokeDasharray={`${filled * LENGTH} ${LENGTH}`} transform="rotate(-90 60 60)"
        />
      </svg>
      <svg viewBox="0 0 120 120">
        <path
          transform="translate(60 60) scale(.16) translate(-512 -512)" fill="var(--text-primary)"
          d="M512 372 a84 84 0 0 1 44 155.5 L588 660 H436 L468 527.5 A84 84 0 0 1 512 372 Z"
        />
      </svg>
    </span>
  )
}
