// Films linked from Wikipedia pages, resolved to exact IMDb ids through Wikidata.
// By default only tables are read, which is where award pages keep their winners. "all" reads the whole article.
import { UA, decode } from '../lib.mjs'
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function get(url, init = {}, tries = 3) {
  for (let n = 1; ; n++) {
    const r = await fetch(url, { ...init, headers: { 'user-agent': UA, ...init.headers }, signal: AbortSignal.timeout(40000) }).catch(e => ({ ok: false, status: e.message }))
    if (r.ok) return r
    if (n >= tries || r.status === 404) throw new Error(r.status === 404 ? 'No such Wikipedia page' : `Wikipedia answered with error ${r.status}`)
    await sleep(Math.min(65, +r.headers?.get('retry-after') || n * 3) * 1000)
  }
}
// Wikipedia limits bursts, so pages are read one at a time with a pause
let queue = Promise.resolve()
const inTurn = f => { const p = queue.then(f); queue = p.catch(() => {}).then(() => sleep(400)); return p }
const LINK = /<i\b[^>]*>(?:\s*<(?:b|span)\b[^>]*>)*\s*<a\b[^>]*href="(?:https:\/\/en\.wikipedia\.org)?\/wiki\/([^"#:]+|[^"#:]+:_[^"#]+)"|<a\b[^>]*href="(?:https:\/\/en\.wikipedia\.org)?\/wiki\/([^"#:]+|[^"#:]+:_[^"#]+)"[^>]*>\s*(?:<b>)?<i\b/g
export function links(html, { all, winners, from, until } = {}) {
  if (from) html = html.slice(Math.max(0, html.search(new RegExp(`id="${from}"`))))
  if (until) { const e = html.search(new RegExp(`id="${until}"`)); if (e > 0) html = html.slice(0, e) }
  html = html.replace(/<(style|sup)\b[\s\S]*?<\/\1>/g, '').replace(/<table[^>]*class="[^"]*(?:navbox|sidebar|infobox)[\s\S]*?<\/table>/g, '')
  const out = new Map(), take = (s, year) => { for (const m of s.matchAll(LINK)) { const t = decodeURIComponent(decode(m[1] || m[2])).replaceAll('_', ' '); if (!out.has(t)) out.set(t, year) } }
  if (all) take(html)
  else for (const [table] of html.matchAll(/<table[^>]*class="[^"]*wikitable[\s\S]*?<\/table>/g)) {
    let year
    for (const row of table.split(/<tr\b/).slice(1)) {
      year = row.replace(/<i\b[\s\S]*?<\/i>/g, '').replace(/<[^>]+>/g, ' ').match(/\b(19|20)\d\d\b/)?.[0] || year
      if (!winners || /background|<b>/.test(row)) take(row, year)
    }
  }
  return out
}
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))
// Article names to IMDb ids. Names that turn out to be redirects are looked up once more under their real name.
export async function resolve(titles) {
  const out = new Map(), lookup = async names => {
    for (const part of chunks(names, 300)) {
      const query = `SELECT ?t ?i WHERE { VALUES ?t { ${part.map(t => JSON.stringify(t) + '@en').join(' ')} } ?a schema:name ?t; schema:isPartOf <https://en.wikipedia.org/>; schema:about ?f. ?f wdt:P345 ?i. FILTER(STRSTARTS(?i, "tt")) }`
      const d = await (await get('https://query.wikidata.org/sparql', { method: 'POST', headers: { accept: 'application/sparql-results+json' }, body: new URLSearchParams({ query }) })).json()
      for (const b of d.results.bindings) out.set(b.t.value, b.i.value)
    }
  }
  const T = [...titles]; await lookup(T)
  const real = new Map()
  for (const part of chunks(T.filter(t => !out.has(t)), 50)) {
    const d = await inTurn(async () => (await get('https://en.wikipedia.org/w/api.php?format=json&formatversion=2&action=query&redirects=1&titles=' + encodeURIComponent(part.join('|')))).json())
    for (const r of d.query?.redirects || []) real.set(r.from, r.to)
  }
  await lookup([...new Set(real.values())])
  for (const [from, to] of real) if (out.has(to)) out.set(from, out.get(to))
  return out
}
// Sources that are read in the same build share one lookup
let batch
function shared(titles) {
  batch ||= { names: new Set() }
  const b = batch; titles.forEach(t => b.names.add(t))
  return b.done ||= (async () => { let q; do { q = queue; await q; await sleep(50) } while (q !== queue); batch = null; return resolve(b.names) })()
}
export default async function (feed) {
  const found = new Map()
  const pages = await Promise.all([feed.url].flat().map(u => inTurn(async () => (await get(u)).text())))
  for (const html of pages) for (const [t, y] of links(html, feed.read)) if (!found.has(t)) found.set(t, y)
  const ids = await shared([...found.keys()]), out = new Map()
  for (const [t, year] of found) { const imdb = ids.get(t); if (imdb && !out.has(imdb)) out.set(imdb, { imdb, kind: 'film', ...(feed.award && year && { reason: year }) }) }
  return [...out.values()]
}
