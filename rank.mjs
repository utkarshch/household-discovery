import { dice } from './lib.mjs'
// The four dials a row can turn, 0 to 100. Being unknown earns nothing.
export const DEFAULT_MIX = { quality: 40, agreement: 25, fresh: 30, shuffle: 60 }
const clamp = n => Math.min(1, Math.max(0, n))
export function parts(item, day, rowId) {
  const age = item.added ? (Date.parse(day) - Date.parse(item.added)) / 864e5 : Infinity
  return {
    quality: item.kind === 'film' ? clamp((item.rating - 6.5) / 2) : clamp(Math.log2(1 + (item.score || 0)) / 5),
    agreement: clamp((item.sources.reduce((n, s) => n + (s.picks || 1), 0) - 1) / 2),
    fresh: clamp(1 - age / 21), // a newly found title fades over three weeks
    shuffle: dice(day + rowId + item.id)
  }
}
// Points out of 100 for one title. The portal page uses the same sums for its preview.
export function weigh(raw, mix) {
  const m = { ...DEFAULT_MIX, ...mix }, sum = Object.values(m).reduce((a, b) => a + b, 0) || 1, points = {}
  for (const k in raw) points[k] = 100 * raw[k] * m[k] / sum
  return { points, total: Object.values(points).reduce((a, b) => a + b, 0) }
}
// order "source" keeps the list's own order
export function rank(items, day, { id = '', mix, order, limit = Infinity } = {}) {
  const scored = items.map(item => { const raw = parts(item, day, id); for (const k in raw) raw[k] = Math.round(raw[k] * 1000) / 1000; return { item, raw, ...weigh(raw, mix) } })
  if (order !== 'source') scored.sort((a, b) => (a.item.poster === false) - (b.item.poster === false) || b.total - a.total)
  return scored.slice(0, limit)
}
