// Gera os PNGs do PWA (e o favicon.ico) a partir dos SVGs em public/icons.
// Uso: node scripts/generate-icons.mjs   (precisa do Chromium do Playwright)
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const targets = [
  ['icon.svg', 'icon-192.png', 192],
  ['icon.svg', 'icon-512.png', 512],
  ['icon-maskable.svg', 'icon-maskable-512.png', 512],
  ['icon-maskable.svg', 'apple-touch-icon.png', 180],
  ['icon.svg', 'favicon-32.png', 32],
]

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [src, out, size] of targets) {
  const svg = readFileSync(`public/icons/${src}`, 'utf8')
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  )
  await page.screenshot({ path: `public/icons/${out}`, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } })
}
await browser.close()

// favicon.ico = cabeçalho ICO + PNG 32x32 embutido
const png = readFileSync('public/icons/favicon-32.png')
const header = Buffer.alloc(22)
header.writeUInt16LE(0, 0) // reservado
header.writeUInt16LE(1, 2) // tipo: ícone
header.writeUInt16LE(1, 4) // 1 imagem
header.writeUInt8(32, 6) // largura
header.writeUInt8(32, 7) // altura
header.writeUInt8(0, 8) // paleta
header.writeUInt8(0, 9) // reservado
header.writeUInt16LE(1, 10) // planos
header.writeUInt16LE(32, 12) // bits por pixel
header.writeUInt32LE(png.length, 14) // tamanho da imagem
header.writeUInt32LE(22, 18) // deslocamento
writeFileSync('public/favicon.ico', Buffer.concat([header, png]))
console.log('ícones gerados')
