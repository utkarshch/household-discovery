import { getText, lines } from '../lib.mjs'
export function parse(html) {
  const L = lines(html), out = []
  L.forEach((l, i) => {
    const m = l.match(/^\d{1,3}\. (.+) \((\d{4})(?:[-–]\d+)?\)$/)
    if (!m) return
    const by = L.slice(i + 1, i + 5).find(x => /^Chosen by /.test(x))
    out.push({ title: m[1], year: +m[2], director: (L[i + 1] || '').replace(/, [^,]+$/, ''), reason: by, kind: 'film' })
  })
  return out
}
export default async feed => parse(await getText(feed.url))
