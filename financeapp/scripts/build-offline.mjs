/** Depois do build: lista todos os arquivos de out/ no service worker (out/sw.js). */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const OUT = 'out'
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
/** O endereço como o app pede: /gastos.html é servido em /gastos. */
const toUrl = (file) => `/${relative(OUT, file).split('\\').join('/')}`.replace(/\/index\.html$/, '/').replace(/\.html$/, '')

const files = walk(OUT)
  .filter((f) => !/(sw\.js|\.map|\.txt)$/.test(f))
  .sort()
  .map((f) => [toUrl(f), `sha256-${createHash('sha256').update(readFileSync(f)).digest('base64')}`])
const template = readFileSync('scripts/sw-template.js', 'utf8')
const version = createHash('sha256').update(template).update(JSON.stringify(files)).digest('hex').slice(0, 16)
writeFileSync(join(OUT, 'sw.js'), template.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files)))
console.log(`Modo sem internet: ${files.length} arquivos, versão ${version}`)
