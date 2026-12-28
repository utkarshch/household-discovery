// Reads any public web page that lists films. IMDb links are exact; otherwise it looks for "Title (Year)".
import { UA, lines } from '../lib.mjs'
import { parse as programme } from './experimenta.mjs'
const Y = '(?:19|20)\\d\\d', NOW = new Date().getFullYear() + 1
const MONTH = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}$/i
const tidy = t => t.replace(/^(?:capsule|list candidate|apocrypha candidate|saturday short|\d+\*?\.)\s*:?\s+(?=\S)/i, '').replace(/^\s*(?:#?(?:\d{1,4}\s*[.)–-]|\d{1,3}\s*:)\s+|[-•*–]\s+)/, '').replace(/^["“‘']+|["”’',:–-]+$/g, '').trim()
export function fromLines(L) {
  const out = []
  for (const l of L) {
    if (/^(↑|\^|\d+ \d+ )/.test(l)) continue // footnotes
    const id = l.match(/\btt\d{7,8}\b/)?.[0]
    if (id) { out.push({ imdb: id, kind: 'film' }); continue }
    // "Title (1999)", "Title (Director, 1999)", "Title [Other title] (1999)" or a whole line "Title, 1999"
    const m = l.match(new RegExp(`^(.{1,110}?)\\s*\\((?:[^()]{0,60}[,\\s])?(${Y})(?:[-–/]\\d{0,4})?\\)`)) || (l.length < 110 && l.match(new RegExp(`^(.{1,90}?),\\s*(${Y})$`)))
    if (!m || +m[2] > NOW) continue
    const title = tidy(m[1].replace(/\s*\[(?:AKA )?([^\]]+)\]\s*$/i, ' ($1)'))
    if (title && !MONTH.test(title) && title.split(' ').length <= 16) out.push({ title, year: +m[2], kind: 'film' })
  }
  const seen = new Set()
  return out.filter(o => { const k = o.imdb || `${o.title.toLowerCase()}|${o.year}`; return !seen.has(k) && seen.add(k) })
}
export function parse(html) {
  const exact = [...new Set([...html.matchAll(/imdb\.com\/(?:[a-z]{2}\/)?title\/(tt\d{7,8})/g)].map(m => m[1]))].map(imdb => ({ imdb, kind: 'film' }))
  const L = lines(html), named = fromLines(L.filter(l => !/\btt\d{7,8}\b/.test(l))), prog = programme(html)
  return [exact, named, prog].sort((a, b) => b.length - a.length)[0]
}
// Follows a site's robots.txt rules for general visitors: the longest matching rule wins
export function allowed(robots, path) {
  let mine = false, inAgents = false; const rules = []
  for (const raw of robots.split('\n')) {
    const [, k, v] = raw.replace(/#.*/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) || []
    if (!k) continue
    const key = k.toLowerCase()
    if (key === 'user-agent') { mine = (inAgents && mine) || v === '*'; inAgents = true; continue }
    inAgents = false
    if (mine && v && (key === 'allow' || key === 'disallow')) rules.push({ ok: key === 'allow', v })
  }
  const hit = rules.filter(r => new RegExp('^' + r.v.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')).test(path)).sort((a, b) => b.v.length - a.v.length || b.ok - a.ok)[0]
  return !hit || hit.ok
}
const get = (u, ms) => fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(ms) })
const rules = new Map()
export async function read(url) {
  const u = new URL(url)
  if (u.protocol !== 'https:') throw new Error('The link must start with https://')
  if (!rules.has(u.origin)) rules.set(u.origin, get(new URL('/robots.txt', u), 12000).then(r => r.ok && /text\/plain/.test(r.headers.get('content-type') || '') ? r.text() : '').catch(() => ''))
  if (!allowed(await rules.get(u.origin), u.pathname + u.search)) throw new Error('This site asks automated readers to stay away. Paste the titles as a list instead')
  const r = await get(u, 40000).catch(() => { throw new Error('The site did not answer') })
  if (!r.ok) throw new Error([401, 403, 429].includes(r.status) ? 'This site blocks automated readers. Paste the titles as a list instead' : `The site answered with error ${r.status}`)
  return r.text()
}
export default async function (feed) {
  // Wikipedia links films to their own articles, which is more exact than reading names
  if (new URL(feed.url).hostname.endsWith('en.wikipedia.org')) return (await import('./wikipedia.mjs')).default({ ...feed, read: { all: true } })
  const items = parse(await read(feed.url))
  if (!items.length) throw new Error('No film titles with years or IMDb links found on this page. Paste the titles as a list instead')
  return items
}
