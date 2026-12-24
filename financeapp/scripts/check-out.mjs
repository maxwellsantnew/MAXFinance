/**
 * Confere o que vai ser publicado: npm run build && node scripts/check-out.mjs
 *
 * Lê os arquivos prontos de out/, não o código-fonte: assim pega também o que uma
 * biblioteca atualizada trouxer escondido. Qualquer problema faz o script falhar.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join, relative } from 'node:path'

const OUT = process.argv[2] ?? 'out'
const TEXTO = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest', '.txt', '.xml'])

/** Endereços que aparecem só como texto dentro das bibliotecas. Nenhum é requisitado, e a CSP bloquearia. */
const SO_TEXTO = {
  'www.w3.org': 'nomes dos formatos SVG, XHTML e MathML',
  'json-schema.org': 'nome do formato, no zod',
  'nextjs.org': 'link de ajuda em mensagem de erro do Next.js',
  'reactjs.org': 'link de ajuda em mensagem de erro do React',
  'react.dev': 'link de ajuda em mensagem de erro do React',
  'fb.me': 'link de ajuda em mensagem de erro do prop-types (recharts)',
  'github.com': 'licença e links de ajuda (core-js, date-fns, zustand)',
  'stackoverflow.com': 'comentário do Tailwind na folha de estilo',
  'tailwindcss.com': 'comentário de licença do Tailwind',
}

/**
 * Trechos conhecidos que criam (ou poderiam criar) código a partir de texto. A CSP não
 * deixa nenhum rodar; cada um tem um caminho alternativo que não precisa disso.
 */
const CODIGO_CONHECIDO = [
  { trecho: /Function\("return this"\)\(\)/, motivo: 'webpack, core-js e lodash procurando o objeto global em navegador antigo' },
  { trecho: /try\{return Function\(""\),!0\}catch/, motivo: 'zod testando se pode gerar código; com a CSP não pode, e ele valida do jeito comum' },
  { trecho: /compile\(\)\{let \w+=Function,/, motivo: 'atalho de velocidade do zod, usado só se o teste acima passar' },
  { trecho: /\w+=Function,\w+=\w+\(\[\]\.concat\)/, motivo: 'core-js: Function.prototype.bind para navegador que não tem' },
]

const PROIBIDO = ['__demo', 'supabase', 'anthropic']

/** Precisam estar na CSP de toda página. */
const CSP_MINIMA = ["default-src 'none'", "connect-src 'self'", "base-uri 'none'", "form-action 'none'"]

const problemas = []
const usados = new Set()
const listar = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listar(join(dir, e.name)) : [join(dir, e.name)]))
const perto = (texto, i) => texto.slice(Math.max(0, i - 40), i + 60).replace(/\s+/g, ' ')
const semEntidades = (s) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')

if (!existsSync(join(OUT, 'index.html'))) {
  console.error(`Não achei ${OUT}/index.html. Rode antes: npm run build`)
  process.exit(1)
}

const arquivos = listar(OUT)
for (const arquivo of arquivos) {
  const nome = relative(OUT, arquivo)
  const falha = (texto) => problemas.push(`${nome}: ${texto}`)
  if (nome.endsWith('.map')) falha('sourcemap publicado')
  if (!TEXTO.has(extname(arquivo))) continue
  const texto = readFileSync(arquivo, 'utf8')

  if (/[#@]\s*sourceMappingURL=/.test(texto)) falha('aponta para um sourcemap')
  for (const palavra of PROIBIDO) {
    const i = texto.toLowerCase().indexOf(palavra)
    if (i >= 0) falha(`contém "${palavra}": …${perto(texto, i)}…`)
  }

  // Sem ponto no nome não é um site: são exemplos que o core-js usa para testar o navegador.
  for (const m of texto.matchAll(/\b(?:https?|wss?):\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    const dominio = m[1].toLowerCase()
    if (dominio in SO_TEXTO) usados.add(`${dominio}: ${SO_TEXTO[dominio]}`)
    else falha(`endereço externo ${m[0]}: …${perto(texto, m.index)}…`)
  }

  // Chamada direta (eval(...), Function(...)) ou apelido (let F = Function), que os minificadores usam.
  for (const m of texto.matchAll(/(?<![\w$.])(?:(?:eval|Function)\s*\(|(?<==\s*)(?:eval|Function)\s*[,;)])/g)) {
    const conhecido = CODIGO_CONHECIDO.find((c) => c.trecho.test(texto.slice(Math.max(0, m.index - 30), m.index + 60)))
    if (conhecido) usados.add(`Function(): ${conhecido.motivo}`)
    else falha(`cria código a partir de texto: …${perto(texto, m.index)}…`)
  }

  if (extname(arquivo) === '.html') {
    const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i.exec(texto)
    const csp = semEntidades(meta?.[1] ?? '')
    if (!meta) falha('página sem CSP')
    for (const regra of meta ? CSP_MINIMA : []) if (!csp.split(/;\s*/).includes(regra)) falha(`CSP sem ${regra}`)
    const scripts = /script-src([^;]*)/.exec(csp)?.[1] ?? ''
    if (/'unsafe-(inline|eval)'|\*|https?:/.test(scripts)) falha(`CSP permite script demais:${scripts}`)
    // A CSP só vale para o que vem depois dela.
    if (meta && texto.search(/<(script|link|style|img)\b/i) < meta.index) falha('algo é carregado antes da CSP')
    for (const m of texto.matchAll(/<script\b([^>]*)>/gi)) {
      if (!/\ssrc=/.test(m[1]) && !/type="application\/json"/.test(m[1])) falha('script dentro da página: a CSP bloqueia')
    }
    for (const m of texto.matchAll(/\s(?:src|href|action|poster|srcset)="((?:https?:)?\/\/[^"]*)"/gi)) falha(`carrega ou abre endereço externo: ${m[1]}`)
  }
  if (extname(arquivo) === '.css') {
    for (const m of texto.matchAll(/url\(\s*["']?((?:https?:)?\/\/[^"')]*)/gi)) falha(`carrega endereço externo: ${m[1]}`)
  }
}

for (const esperado of ['sw.js', '404.html', 'manifest.webmanifest', 'theme-init.js']) {
  if (!existsSync(join(OUT, esperado))) problemas.push(`falta o arquivo ${esperado}`)
}

console.log(`${arquivos.length} arquivos conferidos em ${OUT}/`)
if (usados.size > 0) console.log(`Exceções conhecidas encontradas:\n${[...usados].sort().map((u) => `  - ${u}`).join('\n')}`)
if (arquivos.some((f) => TEXTO.has(extname(f)) && readFileSync(f, 'utf8').includes('[PREENCHER'))) {
  console.warn('Aviso: há textos [PREENCHER ...] em src/lib/legal.ts. Complete antes de publicar.')
}
if (problemas.length > 0) {
  console.error(`\n${problemas.length} problema(s):\n${problemas.map((p) => `  ✗ ${p}`).join('\n')}`)
  process.exit(1)
}
console.log('Tudo certo.')
