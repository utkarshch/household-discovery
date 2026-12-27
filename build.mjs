import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { variants } from './lib.mjs'
import { lookup, choose, passes } from './imdb.mjs'
import { rank } from './rank.mjs'
import { check } from './stremio.mjs'
import { length } from './youtube.mjs'
const json = async p => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'))
const [feeds, rows, hidden] = await Promise.all(['config/feeds.json', 'config/rows.json', 'config/hidden.json'].map(json))
const day = process.env.DAY || new Date().toISOString().slice(0, 10)
const report = { day, feeds: {}, rows: {} }

// 1. Source: every feed returns plain listings. One broken feed must not stop the rest.
const raw = {}
await Promise.all(Object.entries(feeds).map(async ([id, f]) => {
  if (f.plugin === 'imdb') { raw[id] = []; return }
  const saved = `data/snapshots/${id}.json`
  try {
    raw[id] = await (await import(`./feeds/${f.plugin}.mjs`)).default(f, id)
    if (!raw[id].length) throw new Error('the page had no recognisable titles')
    if (process.env.SAVE_SNAPSHOTS && f.url) { await mkdir(new URL('data/snapshots/', import.meta.url), { recursive: true }); await writeFile(new URL(saved, import.meta.url), JSON.stringify(raw[id], null, 1)) }
  } catch (e) {
    // Curated lists rarely change, so a saved copy is better than an empty row
    raw[id] = await json(saved).catch(() => [])
    report.feeds[id] = { error: e.message + (raw[id].length ? ' (used the saved copy)' : '') }
  }
}))
// 2. Match: names become IMDb ids
const all = Object.values(raw).flat(), dbFeeds = Object.entries(feeds).filter(([, f]) => f.plugin === 'imdb')
const db = await lookup({ names: all.filter(i => i.kind === 'film' && !i.imdb).map(i => i.title), ids: new Set(all.map(i => i.imdb).filter(Boolean)), filters: dbFeeds.map(([, f]) => f.filter) })
dbFeeds.forEach(([id, f], n) => {
  const per = {}, cap = f.filter.perDecade ?? Infinity
  raw[id] = db.hits[n].sort((a, b) => b.rating - a.rating).filter(t => { const d = Math.floor(t.year / 10); return (per[d] = (per[d] || 0) + 1) <= cap }).map(t => ({ ...t, kind: 'film' }))
})
const pool = new Map(), byFeed = {}
for (const [feed, items] of Object.entries(raw)) {
  const missed = []; let filtered = 0; byFeed[feed] = new Set()
  for (const it of items) {
    let hit = it
    if (it.kind === 'film') {
      const cands = it.imdb ? [] : [...new Map(variants(it.title).flatMap(v => db.byName.get(v) || []).map(t => [t.imdb, t])).values()]
      hit = it.votes != null ? it : it.imdb ? db.byId.get(it.imdb) : choose(it, cands)
      if (!hit) { missed.push(it.imdb || `${it.title} (${it.year})`); continue }
      if (feeds[feed].filter && !passes(hit, feeds[feed].filter)) { filtered++; continue }
    }
    const id = it.kind === 'film' ? hit.imdb : `ytv-${it.yt}`
    if (hidden.hide.includes(id) || byFeed[feed].has(id)) continue
    byFeed[feed].add(id)
    const known = pool.get(id) || { ...hit, id, kind: it.kind, description: it.description, sources: [] }
    known.sources.push({ feed, picks: it.picks, label: feeds[feed].label, reason: it.reason })
    pool.set(id, known)
  }
  report.feeds[feed] = { ...report.feeds[feed], found: items.length, usable: byFeed[feed].size, filtered, unmatched: missed }
}
// Films without a Stremio page are dead ends, so leave them out and say so in the report
const seen = await check([...pool.values()].filter(i => i.kind === 'film').map(i => i.id))
report.noStremioPage = []
for (const [id, i] of pool) if (i.kind === 'film' && seen[id]) {
  i.poster = seen[id].poster
  if (!seen[id].page) { report.noStremioPage.push(`${i.title} (${i.year})`); pool.delete(id); for (const s of Object.values(byFeed)) s.delete(id) }
}
// 3. Rank and 4. publish as static Stremio add-on files
const out = new URL('./dist/', import.meta.url)
await rm(out, { recursive: true, force: true })
const put = async (path, data) => { const f = new URL(path, out); await mkdir(new URL('.', f), { recursive: true }); await writeFile(f, typeof data === 'string' ? data : JSON.stringify(data)) }
const why = i => i.kind === 'video' ? i.sources[0].reason || i.sources[0].label : i.sources.map(s => s.reason ? `${s.label}. ${s.reason}` : s.label).join(' · ')
const preview = i => i.kind === 'film'
  ? { id: i.id, type: 'movie', name: i.title, releaseInfo: String(i.year || ''), genres: i.genres, poster: `https://images.metahub.space/poster/small/${i.id}/img`, posterShape: 'poster', description: why(i) }
  : { id: i.id, type: 'channel', name: i.title, poster: `https://i.ytimg.com/vi/${i.yt}/hqdefault.jpg`, posterShape: 'landscape', ...(i.seconds && { runtime: length(i.seconds) }), description: [why(i), i.description].filter(Boolean).join('\n\n') }
const catalogs = [], videos = new Map()
for (const row of rows) {
  const collect = fs => [...new Set(fs.flatMap(f => [...(byFeed[f] || [])]))].map(id => pool.get(id))
  const skip = new Set((row.except || []).flatMap(f => [...byFeed[f]]))
  let name = row.name, items = collect(row.feeds).filter(i => !skip.has(i.id))
  if (!items.length && row.fallback) { name = row.fallback.name; items = collect(row.fallback.feeds) }
  report.rows[row.id] = { name, items: items.length }
  if (!items.length) continue
  const top = rank(items, day + row.id, row.limit)
  top.filter(i => i.kind === 'video').forEach(i => videos.set(i.id, i))
  // Stremio asks for the next page as skip=100, skip=200 and so on
  catalogs.push({ type: row.type, id: row.id, name, ...(row.pages && { extra: [{ name: 'skip' }] }) })
  const size = row.pages ? 100 : top.length
  for (let n = 0; n < top.length; n += size) await put(`catalog/${row.type}/${row.id}${n ? `/skip=${n}` : ''}.json`, { metas: top.slice(n, n + size).map(preview) })
  if (row.pages && top.length % size === 0) await put(`catalog/${row.type}/${row.id}/skip=${top.length}.json`, { metas: [] })
}
for (const v of videos.values()) {
  const meta = { meta: { ...preview(v), background: `https://i.ytimg.com/vi/${v.yt}/hqdefault.jpg`, behaviorHints: { defaultVideoId: v.id }, videos: [{ id: v.id, title: v.title, thumbnail: `https://i.ytimg.com/vi/${v.yt}/mqdefault.jpg` }] } }
  const stream = { streams: [{ ytId: v.yt, name: 'YouTube', description: [v.title, why(v)].join('\n') }, { externalUrl: `https://www.youtube.com/watch?v=${v.yt}`, name: 'Open in YouTube', description: 'Use this if the built-in player fails' }] }
  await put(`meta/channel/${v.id}.json`, meta); await put(`stream/channel/${v.id}.json`, stream)
}
await put('manifest.json', { id: 'community.household.discovery', version: `0.1.${day.replaceAll('-', '')}`, name: 'Household Discovery', description: 'Our own rows of opinionated films, shorts and videos. Video picks: HackerTube, hackertube.org (ODC-By 1.0).', resources: ['catalog', { name: 'meta', types: ['channel'], idPrefixes: ['ytv-'] }, { name: 'stream', types: ['channel'], idPrefixes: ['ytv-'] }], types: ['movie', 'channel'], catalogs })
await put('_headers', '/*\n  Access-Control-Allow-Origin: *\n')
await put('.nojekyll', '')
await mkdir(new URL('./cache/', import.meta.url), { recursive: true })
await writeFile(new URL('./cache/report.json', import.meta.url), JSON.stringify(report, null, 1))
for (const [k, v] of Object.entries(report.feeds)) console.log(`feed ${k}: ${v.usable}/${v.found} usable${v.error ? ' ERROR ' + v.error : ''}`)
for (const [k, v] of Object.entries(report.rows)) console.log(`row  ${k}: ${v.items} available as "${v.name}"`)
console.log(`${report.noStremioPage.length} films left out: no Stremio page. Details in cache/report.json`)
const broken = Object.entries(report.feeds).filter(([k, v]) => !feeds[k].optional && !v.usable).map(([k]) => k)
if (process.env.STRICT && broken.length) { console.error(`Not publishing, these feeds are empty: ${broken.join(', ')}`); process.exitCode = 1 }
