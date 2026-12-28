// One pass over IMDb's daily non-commercial files: resolves names to ids and answers "imdb" filter feeds.
import { createReadStream, existsSync, statSync, mkdirSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { createGunzip } from 'node:zlib'
import { createInterface } from 'node:readline'
import { norm, variants } from './lib.mjs'
const FILM = new Set(['movie', 'short', 'tvMovie', 'tvShort', 'tvSpecial', 'video', 'tvMiniSeries'])
const cache = new URL('./cache/', import.meta.url)
async function file(name) {
  mkdirSync(cache, { recursive: true })
  const f = new URL(name, cache)
  if (!existsSync(f) || Date.now() - statSync(f).mtimeMs > 6 * 864e5) {
    const r = await fetch('https://datasets.imdbws.com/' + name)
    if (!r.ok) throw new Error(`IMDb data: ${r.status}`)
    await writeFile(f, Buffer.from(await r.arrayBuffer()))
  }
  return createInterface({ input: createReadStream(f).pipe(createGunzip()), crlfDelay: Infinity })
}
export function passes(t, f) {
  return f.types.includes(t.type) && (!f.genre || t.genres.includes(f.genre)) && !(f.notGenre && t.genres.includes(f.notGenre)) &&
    t.rating >= (f.minRating ?? 0) && t.votes >= (f.minVotes ?? 0) && t.votes <= (f.maxVotes ?? Infinity) &&
    (f.minRuntime == null || t.runtime >= f.minRuntime) && (f.maxRuntime == null || (t.runtime > 0 && t.runtime <= f.maxRuntime)) &&
    (f.minYear == null || t.year >= f.minYear) && (f.maxYear == null || (t.year > 0 && t.year <= f.maxYear))
}
// Picks the IMDb title for a listing, or null when it would be a guess
export function choose(item, cands) {
  let c = cands.filter(t => t.year && Math.abs(t.year - item.year) <= 1)
  if (item.runtime && c.length) {
    const near = c.filter(t => t.runtime && Math.abs(t.runtime - item.runtime) <= Math.max(2, item.runtime * 0.12))
    if (near.length) c = near
    else c = c.filter(t => !t.runtime) // a known, different length means a different film
  }
  if (c.length > 1) { const exact = c.filter(t => t.year === item.year); if (exact.length) c = exact }
  if (c.length === 1) return c[0]
  if (c.length > 1) {
    c.sort((a, b) => b.votes - a.votes)
    if (c[0].votes >= 50 && c[0].votes > 10 * c[1].votes) return c[0]
  }
  return null
}
export async function lookup({ names, ids, filters }) {
  const ratings = new Map()
  for await (const l of await file('title.ratings.tsv.gz')) { const [id, r, v] = l.split('\t'); ratings.set(id, [+r, +v]) }
  const wanted = new Set(names.flatMap(variants)), byName = new Map(), byId = new Map(), hits = filters.map(() => [])
  for await (const l of await file('title.basics.tsv.gz')) {
    const [id, type, name, orig, adult, year, , runtime, genres] = l.split('\t')
    if (!FILM.has(type) || adult === '1') continue
    const [rating, votes] = ratings.get(id) || [0, 0]
    const t = { imdb: id, type, title: name, year: +year || 0, runtime: +runtime || 0, genres: genres === '\\N' ? [] : genres.split(','), rating, votes }
    if (ids.has(id)) byId.set(id, t)
    if (votes) filters.forEach((f, i) => passes(t, f) && hits[i].push(t))
    for (const k of new Set([norm(name), norm(orig)])) if (wanted.has(k)) byName.set(k, [...(byName.get(k) || []), t])
  }
  return { byName, byId, hits }
}
