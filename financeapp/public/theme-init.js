/* Gerado por scripts/generate-palettes.mjs. Aplica o tema antes de a tela aparecer. */
(function () {
  var colors = {"petroleo":["#f9f6ed","#09231e"],"oceano":["#f3f6fa","#111f2e"],"floresta":["#f5f7ef","#152217"],"ameixa":["#f8f4f9","#23192a"],"vinho":["#fcf4f1","#2b181a"],"grafite":["#f5f6f7","#1d1e21"],"ambar":["#faf5eb","#241d14"],"rosa":["#faf4f6","#281920"]}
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
