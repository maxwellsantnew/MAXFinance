/**
 * Gera src/styles/palettes.css e src/lib/theme-colors.ts.
 *
 *   node scripts/generate-palettes.mjs
 *
 * As cores nascem em OKLCH (claridade, intensidade, matiz) e o script ajusta a
 * claridade até o contraste passar no WCAG AA. Assim nenhuma combinação de
 * paleta e tema fica difícil de ler.
 */
import { writeFileSync } from 'node:fs'

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

function oklch(l, c, h) {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const [L, M, S] = [l + 0.3963377774 * a + 0.2158037573 * b, l - 0.1055613458 * a - 0.0638541728 * b, l - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3)
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ]
}
/** Reduz a intensidade até a cor caber na tela (sRGB). */
function hex(l, c, h) {
  let rgb = oklch(l, c, h)
  while (c > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) rgb = oklch(l, (c -= 0.004), h)
  return `#${rgb.map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, '0')).join('')}`
}
const luminance = (value) => {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(value.slice(i, i + 2), 16) / 255))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
/** Anda com a claridade (dir = +1 clareia, -1 escurece) até atingir o contraste em todos os fundos. */
function readable([l, c, h], backgrounds, min, dir) {
  for (let i = 0; i < 100; i++, l += dir * 0.01) {
    const value = hex(l, c, h)
    if (backgrounds.every((bg) => contrast(value, bg) >= min)) return value
  }
  throw new Error('sem contraste possível')
}

/** neutral = matiz e intensidade dos fundos; accent = [claridade, intensidade, matiz] no escuro e no claro. */
const PALETTES = {
  petroleo: { label: 'Petróleo e cobre', neutral: [178, 1], paper: [92, 0.012], dark: [0.68, 0.125, 52], light: [0.43, 0.075, 182] },
  oceano: { label: 'Oceano', neutral: [250, 1], paper: [245, 0.006], dark: [0.72, 0.13, 245], light: [0.5, 0.15, 252] },
  floresta: { label: 'Floresta', neutral: [150, 0.8], paper: [120, 0.01], dark: [0.76, 0.14, 142], light: [0.47, 0.11, 148] },
  ameixa: { label: 'Ameixa', neutral: [310, 1], paper: [320, 0.007], dark: [0.74, 0.13, 310], light: [0.48, 0.16, 308] },
  vinho: { label: 'Vinho', neutral: [12, 0.9], paper: [40, 0.009], dark: [0.72, 0.12, 14], light: [0.45, 0.14, 12] },
  grafite: { label: 'Grafite', neutral: [260, 0.15], paper: [260, 0.002], dark: [0.82, 0.02, 250], light: [0.36, 0.02, 255] },
  ambar: { label: 'Âmbar', neutral: [70, 0.55], paper: [85, 0.014], dark: [0.79, 0.14, 78], light: [0.51, 0.11, 70] },
  rosa: { label: 'Rosa', neutral: [350, 0.8], paper: [350, 0.007], dark: [0.75, 0.14, 352], light: [0.52, 0.17, 354] },
}

function build(palette, mode) {
  const dark = mode === 'dark'
  const [nh, nc] = palette.neutral
  const [ph, pc] = palette.paper
  const n = (l, c) => (dark ? hex(l, c * nc, nh) : hex(l, c, ph))
  const surfaces = dark
    ? { bg: n(0.235, 0.034), card: n(0.278, 0.036), card2: n(0.325, 0.038) }
    : { bg: n(0.972, pc), card: n(0.995, pc * 0.4), card2: n(0.945, pc * 1.25) }
  const all = Object.values(surfaces)
  const dir = dark ? 1 : -1
  const tone = (l, c, h, min = 4.6) => readable([l, c, h], all, min, dir)
  const accentBase = dark ? palette.dark : palette.light
  const solid = readable([dark ? accentBase[0] : accentBase[0], accentBase[1], accentBase[2]], [surfaces.card], 3.2, dir)
  const ink = hex(0.2, 0.03 * nc, nh)
  const onAccent = contrast(solid, '#ffffff') >= 4.5 ? '#ffffff' : ink
  if (contrast(solid, onAccent) < 4.5) throw new Error(`botão sem contraste: ${palette.label} ${mode}`)
  return {
    bg: surfaces.bg,
    'bg-card': surfaces.card,
    'bg-card2': surfaces.card2,
    border: dark ? n(0.385, 0.036) : n(0.885, pc * 1.6),
    'border-light': dark ? n(0.49, 0.036) : n(0.77, pc * 1.8),
    'text-primary': dark ? hex(0.965, 0.008, ph) : hex(0.25, 0.035 * nc, nh),
    'text-secondary': readable([dark ? 0.8 : 0.45, dark ? 0.018 * nc : 0.03 * nc, nh], all, 6, dir),
    'text-muted': readable([dark ? 0.68 : 0.54, dark ? 0.02 * nc : 0.025 * nc, nh], all, 4.6, dir),
    accent: tone(...accentBase),
    'accent-solid': solid,
    'on-accent': onAccent,
    positive: dark ? tone(0.77, 0.14, 155) : tone(0.5, 0.12, 155),
    negative: dark ? tone(0.72, 0.15, 25) : tone(0.53, 0.18, 27),
    warning: dark ? tone(0.82, 0.13, 80) : tone(0.52, 0.11, 70),
    info: dark ? tone(0.76, 0.1, 235) : tone(0.5, 0.12, 245),
  }
}

const block = (selector, scheme, colors) =>
  `${selector} {\n  color-scheme: ${scheme};\n${Object.entries(colors).map(([k, v]) => `  --${k}: ${v};`).join('\n')}\n}`

const css = ['/* Gerado por scripts/generate-palettes.mjs. Não edite à mão. */']
const swatches = {}
for (const [id, palette] of Object.entries(PALETTES)) {
  const dark = build(palette, 'dark')
  const light = build(palette, 'light')
  // Sem atributo nenhum (antes do script de tema rodar) vale a paleta da marca.
  const root = id === 'petroleo' ? ':root, ' : ''
  css.push(block(`${root}[data-palette='${id}']`, 'light', light))
  css.push(block(`${root ? "[data-theme='dark'], " : ''}[data-palette='${id}'][data-theme='dark']`, 'dark', dark))
  swatches[id] = {
    label: palette.label,
    light: { bg: light.bg, card: light['bg-card'], accent: light['accent-solid'], text: light['text-primary'] },
    dark: { bg: dark.bg, card: dark['bg-card'], accent: dark['accent-solid'], text: dark['text-primary'] },
  }
}
writeFileSync('src/styles/palettes.css', `${css.join('\n\n')}\n`)
writeFileSync(
  'src/lib/theme-colors.ts',
  `/** Gerado por scripts/generate-palettes.mjs. Não edite à mão. */\nexport const PALETTE_COLORS = ${JSON.stringify(swatches, null, 2)} as const\n`,
)
writeFileSync('public/theme-init.js', `/* Gerado por scripts/generate-palettes.mjs. Aplica o tema antes de a tela aparecer. */
(function () {
  var colors = ${JSON.stringify(Object.fromEntries(Object.entries(swatches).map(([id, s]) => [id, [s.light.bg, s.dark.bg]])))}
  var saved = {}
  try { saved = JSON.parse(localStorage.getItem('maxfinance-aparencia') || '{}') || {} } catch (e) {}
  var palette = colors[saved.palette] ? saved.palette : 'petroleo'
  var dark = saved.theme === 'dark' || (saved.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  var root = document.documentElement
  root.dataset.palette = palette
  root.dataset.theme = dark ? 'dark' : 'light'
  var meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = colors[palette][dark ? 1 : 0]
})()
`)
console.log(Object.entries(swatches).map(([id, s]) => `${id}: claro ${s.light.bg} ${s.light.accent} | escuro ${s.dark.bg} ${s.dark.accent}`).join('\n'))
