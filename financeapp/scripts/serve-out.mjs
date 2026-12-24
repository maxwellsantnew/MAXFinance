/** Serve out/ no computador com os mesmos cabeçalhos da publicação: npm run preview */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'

const OUT = resolve('out')
const PORT = Number(process.env.PORT ?? 3000)
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json',
}
const isFile = (f) => existsSync(f) && statSync(f).isFile()
const rules = JSON.parse(readFileSync('vercel.json', 'utf8')).headers.map((r) => ({ test: new RegExp(`^${r.source}$`), headers: r.headers }))

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  const base = normalize(join(OUT, path))
  let file = base.startsWith(OUT) ? [base, `${base}.html`, join(base, 'index.html')].find(isFile) : undefined
  res.statusCode = file ? 200 : 404
  file ??= join(OUT, '404.html')
  for (const rule of rules) if (rule.test.test(path)) for (const h of rule.headers) res.setHeader(h.key, h.value)
  // Em localhost não há HTTPS.
  res.removeHeader('Strict-Transport-Security')
  res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream')
  createReadStream(file).pipe(res)
}).listen(PORT, () => console.log(`http://localhost:${PORT}`))
