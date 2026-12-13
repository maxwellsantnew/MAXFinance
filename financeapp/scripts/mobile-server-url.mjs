// Gera mobile/www/app-url.js com o endereço que o app abre.
// A tela de erro (erro.html) usa esse arquivo no botão "Tentar de novo".
// Rodado pelo `npm run mobile:sync`, antes do `cap sync`.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const fallback = JSON.parse(readFileSync(join(root, 'mobile/server.json'), 'utf8')).url
const url = (process.env.CAP_SERVER_URL || fallback).replace(/\/+$/, '')

if (!/^https?:\/\/[^\s"'<>]+$/.test(url)) {
  console.error(`CAP_SERVER_URL inválida: ${url}`)
  process.exit(1)
}

writeFileSync(
  join(root, 'mobile/www/app-url.js'),
  `// Gerado por scripts/mobile-server-url.mjs. Não edite à mão.\nwindow.MAXFINANCE_URL = ${JSON.stringify(url)};\n`,
)
console.log(`App mobile vai abrir: ${url}`)
