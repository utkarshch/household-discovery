import { dice } from './lib.mjs'
// How good people say it is + how many of our sources agree + today's luck. Being unknown earns nothing.
export function score(item, day) {
  const quality = item.kind === 'film' ? Math.min(1, Math.max(0, (item.rating - 6.5) / 2)) : Math.min(1, Math.log2(1 + item.score) / 5)
  const agree = Math.min(1, (item.sources.reduce((n, s) => n + (s.picks || 1), 0) - 1) / 2)
  return (item.kind === 'film' ? 0.4 : 0.25) * quality + 0.25 * agree + 0.6 * dice(day + item.id)
}
export const rank = (items, day, limit = Infinity) => items.map(i => ({ i, s: score(i, day) }))
  .sort((a, b) => (a.i.poster === false) - (b.i.poster === false) || b.s - a.s).map(x => x.i).slice(0, limit)
