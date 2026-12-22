/**
 * Gera todos os ícones e telas de abertura a partir de um único desenho: web, Android e iOS.
 *
 *   npm run icons
 *
 * Usa o Chromium do Playwright. Se ele estiver em outro lugar, informe:
 *   CHROMIUM_PATH=/caminho/do/chrome npm run icons
 *
 * O desenho é o mesmo de src/components/brand/Logo.tsx: se mudar lá, mude aqui.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { chromium } from '@playwright/test'

const PETROLEO = '#06231F'
const COBRE = '#C8743C'
const MARFIM = '#F7F4EC'

// Desenho em uma área de 1024. O anel vai até 328 do centro (276 de raio + metade do traço de 104).
const RAIO = 276
const TRACO = 104
const DIAMETRO = 2 * RAIO + TRACO
const FECHADURA = 'M512 372a84 84 0 0 1 44 155.5L588 660H436L468 527.5A84 84 0 0 1 512 372Z'
const FOLGA = 14 // contorno que arredonda os cantos da fechadura

// SVG ----------------------------------------------------------------------------------
const anelSvg = (cor) => `<circle cx="512" cy="512" r="${RAIO}" fill="none" stroke="${cor}" stroke-width="${TRACO}"/>`
const fechaduraSvg = (cor) =>
  `<path d="${FECHADURA}" fill="${cor}" stroke="${cor}" stroke-width="${FOLGA}" stroke-linejoin="round"/>`

/** `parte`: quanto da largura o anel ocupa (na marca original, 656 de 1024). */
function simbolo({ parte = DIAMETRO / 1024, anel = COBRE, fechadura = MARFIM } = {}) {
  const escala = (parte * 1024) / DIAMETRO
  const desenho = anelSvg(anel) + fechaduraSvg(fechadura)
  if (Math.abs(escala - 1) < 1e-6) return desenho
  return `<g transform="translate(512 512) scale(${+escala.toFixed(5)}) translate(-512 -512)">${desenho}</g>`
}
const svg = (conteudo) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${conteudo}</svg>`
const fundo = (raio = 0) => `<rect width="1024" height="1024"${raio ? ` rx="${raio}"` : ''} fill="${PETROLEO}"/>`

const ICONE = svg(fundo(232) + simbolo())
/** Sangrado: o sistema corta os cantos. O anel (64%) cabe com folga na área segura de 80%. */
const ICONE_CHEIO = svg(fundo() + simbolo())
/** O navegador usa este mesmo arquivo na aba: em tamanho pequeno, o símbolo cresce e continua legível. */
const ICONE_WEB = svg(
  `<style>@media (max-width:40px){g{transform-origin:512px 512px;transform:scale(1.34)}}</style>${fundo(232)}<g>${simbolo()}</g>`,
)
const ICONE_REDONDO = svg(`<circle cx="512" cy="512" r="512" fill="${PETROLEO}"/>` + simbolo())

/**
 * Aba do navegador: em 16 pixels o desenho original vira um borrão. Aqui o anel
 * cresce até quase a borda e a fechadura fica mais larga, alinhada aos pixels.
 */
const FAVICON = {
  16: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3.5" fill="${PETROLEO}"/>
    <circle cx="8" cy="8" r="6" fill="none" stroke="${COBRE}" stroke-width="2"/>
    <path d="M7 5h2l1 1v1L9 8v1.2L10 11H6L7 9.2V8L6 7V6Z" fill="${MARFIM}"/></svg>`,
  32: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${PETROLEO}"/>
    <circle cx="16" cy="16" r="11.5" fill="none" stroke="${COBRE}" stroke-width="4"/>
    <path d="M16 10a3.6 3.6 0 0 1 2 6.6L19 22H13L14 16.6A3.6 3.6 0 0 1 16 10Z" fill="${MARFIM}" stroke="${MARFIM}" stroke-width=".5" stroke-linejoin="round"/></svg>`,
  48: svg(fundo(224) + simbolo({ parte: 0.8 })),
}

// Android (desenho vetorial: nítido em qualquer tela) ------------------------------------
const AVISO = '<!-- Gerado por scripts/generate-icons.mjs. Não edite à mão. -->'
const circulo = `M${512 - RAIO},512a${RAIO},${RAIO} 0,1 1,${2 * RAIO} 0a${RAIO},${RAIO} 0,1 1,-${2 * RAIO} 0Z`

/** `area`: tamanho do quadro em dp. `anel`: diâmetro do anel em dp. */
function vetorAndroid({ area, anel, corAnel = COBRE, corFechadura = MARFIM }) {
  const escala = +(anel / DIAMETRO).toFixed(6)
  const canto = +(area / 2 - 512 * escala).toFixed(4)
  return `<?xml version="1.0" encoding="utf-8"?>
${AVISO}
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${area}dp"
    android:height="${area}dp"
    android:viewportWidth="${area}"
    android:viewportHeight="${area}">
    <group
        android:scaleX="${escala}"
        android:scaleY="${escala}"
        android:translateX="${canto}"
        android:translateY="${canto}">
        <path
            android:pathData="${circulo}"
            android:strokeColor="${corAnel}"
            android:strokeWidth="${TRACO}" />
        <path
            android:fillColor="${corFechadura}"
            android:pathData="${FECHADURA}"
            android:strokeColor="${corFechadura}"
            android:strokeLineJoin="round"
            android:strokeWidth="${FOLGA}" />
    </group>
</vector>
`
}

const ICONE_ADAPTATIVO = `<?xml version="1.0" encoding="utf-8"?>
${AVISO}
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/petroleo" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <!-- Android 13+: ícone de uma cor só, pintado pelo tema da pessoa. -->
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`

// Favicon (várias imagens PNG em um arquivo .ico) -------------------------------------------
function ico(imagens) {
  const cabecalho = Buffer.alloc(6 + 16 * imagens.length)
  cabecalho.writeUInt16LE(1, 2)
  cabecalho.writeUInt16LE(imagens.length, 4)
  let posicao = cabecalho.length
  imagens.forEach(({ tamanho, png }, i) => {
    const em = 6 + 16 * i
    cabecalho.writeUInt8(tamanho, em)
    cabecalho.writeUInt8(tamanho, em + 1)
    cabecalho.writeUInt16LE(1, em + 4)
    cabecalho.writeUInt16LE(32, em + 6)
    cabecalho.writeUInt32LE(png.length, em + 8)
    cabecalho.writeUInt32LE(posicao, em + 12)
    posicao += png.length
  })
  return Buffer.concat([cabecalho, ...imagens.map((i) => i.png)])
}

// Gravar ---------------------------------------------------------------------------------
const gravar = (arquivo, conteudo) => {
  mkdirSync(dirname(arquivo), { recursive: true })
  writeFileSync(arquivo, conteudo)
  console.log(arquivo)
}

const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const pagina = await navegador.newPage()

async function desenhar(desenho, tamanho, { opaco = false } = {}) {
  await pagina.setViewportSize({ width: tamanho, height: tamanho })
  await pagina.setContent(
    `<body style="margin:0">${desenho.replace('<svg ', `<svg width="${tamanho}" height="${tamanho}" style="display:block" `)}</body>`,
  )
  const png = await pagina.screenshot({ omitBackground: !opaco })
  // Byte 25 = tipo de cor; 2 = RGB. A App Store recusa ícone com canal de transparência.
  if (opaco && png[25] !== 2) throw new Error('o PNG deveria sair sem transparência')
  return png
}

try {
  // Navegador e app instalado pela tela de início
  gravar('public/icons/icon.svg', `${ICONE_WEB}\n`)
  gravar('public/icons/icon-maskable.svg', `${ICONE_CHEIO}\n`)
  gravar('public/icons/icon-192.png', await desenhar(ICONE, 192))
  gravar('public/icons/icon-512.png', await desenhar(ICONE, 512))
  gravar('public/icons/icon-maskable-512.png', await desenhar(ICONE_CHEIO, 512, { opaco: true }))
  gravar('public/icons/apple-touch-icon.png', await desenhar(ICONE_CHEIO, 180, { opaco: true }))
  const abas = []
  for (const [tamanho, desenho] of Object.entries(FAVICON)) abas.push({ tamanho: +tamanho, png: await desenhar(desenho, +tamanho) })
  gravar('public/favicon.ico', ico(abas))

  // Imagens de origem, em alta resolução
  const abertura = await desenhar(svg(fundo() + simbolo({ parte: 0.15 })), 2732, { opaco: true })
  gravar('resources/icon-only.png', await desenhar(ICONE_CHEIO, 1024, { opaco: true }))
  gravar('resources/icon-foreground.png', await desenhar(svg(simbolo({ parte: 48 / 108 })), 1024))
  gravar('resources/icon-background.png', await desenhar(svg(fundo()), 1024, { opaco: true }))
  gravar('resources/splash.png', abertura)
  gravar('resources/splash-dark.png', abertura)

  // Android: 108dp de quadro, 72dp visíveis, 66dp garantidos em qualquer formato de ícone
  const res = 'android/app/src/main/res'
  gravar(`${res}/drawable/ic_launcher_foreground.xml`, vetorAndroid({ area: 108, anel: 48 }))
  gravar(`${res}/drawable/ic_launcher_monochrome.xml`, vetorAndroid({ area: 108, anel: 48, corAnel: '#FFFFFF', corFechadura: '#FFFFFF' }))
  gravar(`${res}/mipmap-anydpi-v26/ic_launcher.xml`, ICONE_ADAPTATIVO)
  gravar(`${res}/mipmap-anydpi-v26/ic_launcher_round.xml`, ICONE_ADAPTATIVO)
  // Abertura: 288dp de quadro, e o Android só mostra um círculo de 192dp no centro
  gravar(`${res}/drawable/splash_icone.xml`, vetorAndroid({ area: 288, anel: 136 }))
  gravar(`${res}/drawable/ic_stat_maxfinance.xml`, vetorAndroid({ area: 24, anel: 21, corAnel: '#FFFFFF', corFechadura: '#FFFFFF' }))
  // Android 7 não tem ícone adaptativo
  for (const [densidade, tamanho] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
    gravar(`${res}/mipmap-${densidade}/ic_launcher.png`, await desenhar(ICONE, tamanho))
    gravar(`${res}/mipmap-${densidade}/ic_launcher_round.png`, await desenhar(ICONE_REDONDO, tamanho))
  }

  // iOS
  const assets = 'ios/App/App/Assets.xcassets'
  gravar(`${assets}/AppIcon.appiconset/AppIcon-1024.png`, await desenhar(ICONE_CHEIO, 1024, { opaco: true }))
  gravar(`${assets}/Splash.imageset/splash-2732x2732.png`, abertura)
} finally {
  await navegador.close()
}
