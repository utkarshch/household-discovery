import { dice } from './lib.mjs'
// score = who picked it + how many picked it + how little known it is + today's luck
export function score(item, day) {
  const trust = Math.max(...item.sources.map(s => s.trust))
  const agree = Math.min(0.3, 0.15 * (item.sources.length - 1))
  const obscure = item.kind === 'film' ? 0.25 * (1 - Math.min(1, Math.log10((item.votes || 0) + 1) / 5)) : 0
  return trust * 0.6 + agree + obscure + 0.5 * dice(day + item.id)
}
export function rank(items, day, { limit = 60, maxPerFeed = Infinity } = {}) {
  const used = {}
  return items.map(i => ({ i, s: score(i, day) })).sort((a, b) => (a.i.poster === false) - (b.i.poster === false) || b.s - a.s).map(x => x.i)
    .filter(i => { const f = i.sources[0].feed; return (used[f] = (used[f] || 0) + 1) <= maxPerFeed }).slice(0, limit)
}
