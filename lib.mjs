export const UA = 'Mozilla/5.0 (compatible; film-list-reader/0.1)'
export async function getText(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(40000) })
  if (!r.ok) throw new Error(`${r.status} from ${url}`)
  return r.text()
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'" }
export const decode = s => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
export const lines = html => decode(html
  .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
  .replace(/<br\s*\/?>|<\/(p|div|h\d|li|tr)>/gi, '\n')
  .replace(/<[^>]+>/g, '')).split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
export const norm = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^(the|a|an|le|la|les|el|il|der|die|das) /, '')
// "Title (Other title)" can match on either name
export const variants = t => {
  const m = t.match(/^(.*?)\s*\((.+)\)\s*$/)
  return [...new Set([t, ...(m ? [m[1], m[2]] : []), ...t.split(' / ')].map(norm).filter(Boolean))]
}
// Repeatable shuffle value in [0,1): same day gives the same order
export function dice(seed) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.codePointAt(0), 16777619)
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13
  return (h >>> 0) / 4294967296
}
