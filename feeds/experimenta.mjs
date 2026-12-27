import { getText, lines } from '../lib.mjs'
// Programme pages list a title line, then "Director, 2024, India, 16mm, BW, Sound, 25’"
export function parse(html) {
  const L = lines(html), out = []
  L.forEach((l, i) => {
    const m = l.match(/^(.{2,120}?), ((?:19|20)\d\d), (.+?), .*?(\d+(?:\.\d+)?)\s*(?:[’'′‘][’'′‘”″\d]*|min)?\s*$/)
    if (!m || i === 0) return
    let t = i - 1
    // a non-Latin title may sit on its own line below the Latin one
    if (!/\p{Script=Latin}/u.test(L[t]) && t > 0) t--
    if (L[t].length > 140) return
    out.push({ title: L[t], year: +m[2], director: m[1], runtime: Math.round(+m[4]), kind: 'film' })
  })
  return out
}
export default async feed => parse(await getText(feed.url))
