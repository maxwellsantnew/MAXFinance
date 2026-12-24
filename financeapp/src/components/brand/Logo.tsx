/**
 * Marca "Anel-cofre": o anel de um cofre em cobre com a fechadura em marfim.
 * As cores da marca não mudam com o tema.
 */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" className={className} aria-hidden focusable="false">
      <rect width="1024" height="1024" rx="232" fill="#06231F" />
      <circle cx="512" cy="512" r="276" fill="none" stroke="#C8743C" strokeWidth="104" />
      <path
        d="M512 372 a84 84 0 0 1 44 155.5 L588 660 H436 L468 527.5 A84 84 0 0 1 512 372 Z"
        fill="#F7F4EC" stroke="#F7F4EC" strokeWidth="14" strokeLinejoin="round"
      />
    </svg>
  )
}

export function LogoName({ className }: { className?: string }) {
  return (
    <span className={className} style={{ fontFamily: 'var(--font-display)', fontWeight: 700, letterSpacing: '-0.01em' }}>
      MAXFinance
    </span>
  )
}
