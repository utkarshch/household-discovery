import { readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { variants } from './lib.mjs'
import { lookup, choose, passes } from './imdb.mjs'
import { rank } from './rank.mjs'
import { check } from './stremio.mjs'
import { length } from './youtube.mjs'
const json = async p => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'))
const text = await readFile(new URL('config/setup.json', import.meta.url))
const { rows, sources: feeds } = JSON.parse(text)
// Git's own fingerprint of the settings file, so the portal can tell when its changes are live
const setup = createHash('sha1').update(`blob ${text.length}\0`).update(text).digest('hex')
const [owner, repo] = (process.env.GITHUB_REPOSITORY || '').split('/')
const SITE = (process.env.SITE_URL || (repo && `https://${owner}.github.io/${repo}`))?.replace(/\/?$/, '/')
// What the live site remembers about a source: its last good copy, and when each title first appeared
const memory = async id => { try { const r = await fetch(`${SITE}portal/memory/${id}.json`, { signal: AbortSignal.timeout(15000) }); return r.ok ? await r.json() : null } catch { return null } }
const day = process.env.DAY || new Date().toISOString().slice(0, 10)
const report = { day, feeds: {}, rows: {} }

// 1. Source: every feed returns plain listings. One broken feed must not stop the rest.
const LIVE = new Set(['page', 'site', 'wikipedia', 'criterion', 'experimenta', 'bfi'])
const raw = {}, past = {}, keys = {}
await Promise.all(Object.entries(feeds).map(async ([id, f]) => {
  if (f.plugin === 'imdb') { raw[id] = []; return }
  const key = JSON.stringify([f.plugin, f.url, f.follow, f.read]), live = LIVE.has(f.plugin)
  if (live) past[id] = SITE ? await memory(id).then(m => m?.key === key ? m : null) : null
  keys[id] = { key, read: day }
  // Pages that rarely change are only opened again after "every" days
  if (past[id] && f.every && (Date.parse(day) - Date.parse(past[id].read)) / 864e5 < f.every) { raw[id] = past[id].items; keys[id].read = past[id].read; return }
  try {
    raw[id] = await (await import(`./feeds/${f.plugin}.mjs`)).default(f, id)
    if (!raw[id].length) throw new Error('No film titles found')
    // A page that suddenly loses most of its titles has probably changed or been cut short
    const before = past[id]?.items.length || 0
    if (!f.keep && before >= 10 && raw[id].length < before / 3) throw new Error(`Only ${raw[id].length} titles found, down from ${before}`)
    // "keep" sources only show their latest titles, so earlier finds are held on to
    if (f.keep && past[id]) { const k = i => i.imdb || `${i.title}|${i.year}`, got = new Set(raw[id].map(k)); raw[id] = [...raw[id], ...past[id].items.filter(i => !got.has(k(i)))].slice(0, 600) }
  } catch (e) {
    raw[id] = past[id]?.items || await json(`data/snapshots/${id}.json`).catch(() => [])
    keys[id].read = past[id]?.read || null
    report.feeds[id] = { error: e.message, usedCopy: raw[id].length > 0 }
  }
}))
// 2. Match: names become IMDb ids
const all = Object.values(raw).flat(), dbFeeds = Object.entries(feeds).filter(([, f]) => f.plugin === 'imdb')
const db = await lookup({ names: all.filter(i => i.kind === 'film' && !i.imdb).map(i => i.title), ids: new Set(all.map(i => i.imdb).filter(Boolean)), filters: dbFeeds.map(([, f]) => f.filter) })
dbFeeds.forEach(([id, f], n) => {
  const per = {}, cap = f.filter.perDecade ?? Infinity
  raw[id] = db.hits[n].sort((a, b) => b.rating - a.rating).filter(t => { const d = Math.floor(t.year / 10); return (per[d] = (per[d] || 0) + 1) <= cap }).slice(0, 300).map(t => ({ ...t, kind: 'film' }))
})
const pool = new Map(), byFeed = {}
for (const [feed, items] of Object.entries(raw)) {
  const missed = [], first = past[feed]?.first; let filtered = 0; byFeed[feed] = new Set()
  for (const it of items) {
    let hit = it
    if (it.kind === 'film') {
      const cands = it.imdb ? [] : [...new Map(variants(it.title).flatMap(v => db.byName.get(v) || []).map(t => [t.imdb, t])).values()]
      hit = it.votes != null ? it : it.imdb ? db.byId.get(it.imdb) : choose(it, cands)
      if (!hit) { missed.push(it.imdb || `${it.title} (${it.year})`); continue }
      if (feeds[feed].filter && !passes(hit, feeds[feed].filter)) { filtered++; continue }
    }
    const id = it.kind === 'film' ? hit.imdb : `ytv-${it.yt}`
    if (byFeed[feed].has(id)) continue
    byFeed[feed].add(id)
    const known = pool.get(id) || { ...hit, id, kind: it.kind, description: it.description, sources: [] }
    // Titles that turn up after a source was added count as new; its first batch does not
    const added = first ? first[id] || day : null
    if (added && added !== 'start') known.added = [known.added, added].filter(Boolean).sort().at(-1)
    known.sources.push({ feed, picks: it.picks, label: feeds[feed].label, reason: it.reason })
    pool.set(id, known)
  }
  report.feeds[feed] = { ...report.feeds[feed], found: items.length, usable: byFeed[feed].size, filtered, unmatched: missed.slice(0, 80), missed: missed.length, ...(feed in past && { read: keys[feed].read }) }
  if (feed in past) past[feed] = { ...keys[feed], items, first: Object.fromEntries([...byFeed[feed]].map(id => [id, first ? first[id] || day : 'start'])) }
}
// Films without a Stremio page are dead ends, so leave them out and say so in the report
const seen = await check([...pool.values()].filter(i => i.kind === 'film').map(i => i.id))
report.noStremioPage = []
for (const [id, i] of pool) if (i.kind === 'film' && seen[id]) {
  const { plot, director, cast, country, background, logo } = seen[id]
  Object.assign(i, { poster: seen[id].poster, plot, director, cast, country, background, logo, runtime: i.runtime || seen[id].runtime })
  if (!seen[id].page) { report.noStremioPage.push(`${i.title} (${i.year})`); pool.delete(id); for (const s of Object.values(byFeed)) s.delete(id) }
}
for (const [feed, ids] of Object.entries(byFeed)) report.feeds[feed].fresh = [...ids].filter(id => { const d = past[feed]?.first?.[id]; return d && d !== 'start' && Date.parse(day) - Date.parse(d) < 21 * 864e5 }).length
// Only sources that a visible row uses may count towards agreement. The rest are just waiting in the library.
const inUse = new Set(rows.filter(r => !r.off).flatMap(r => r.feeds))
// 3. Rank and 4. publish as static Stremio add-on files
const out = new URL('./dist/', import.meta.url)
await rm(out, { recursive: true, force: true })
const put = async (path, data) => { const f = new URL(path, out); await mkdir(new URL('.', f), { recursive: true }); await writeFile(f, typeof data === 'string' ? data : JSON.stringify(data)) }
const why = i => i.kind === 'video' ? i.sources[0].reason || i.sources[0].label : i.sources.slice(0, 3).map(s => !s.reason ? s.label : /^\d{4}$/.test(s.reason) ? `${s.label}, ${s.reason}` : `${s.label}. ${s.reason}`).join(' · ')
// A row's view of a title: its own sources first, then others in use
const view = (id, own) => { const i = pool.get(id), s = i.sources, mine = s.filter(x => own.includes(x.feed)); return { ...i, sources: [...mine, ...s.filter(x => !mine.includes(x) && inUse.has(x.feed))] } }
const score = i => i.votes ? i.rating.toFixed(1) : undefined
const tile = i => ({ title: i.title, year: i.year, img: i.kind === 'film' ? `https://images.metahub.space/poster/small/${i.id}/img` : `https://i.ytimg.com/vi/${i.yt}/mqdefault.jpg`, ...(i.kind === 'film' ? { id: i.id, imdb: score(i), length: i.runtime ? `${i.runtime} min` : '', by: i.director?.[0], plot: i.plot } : { yt: i.yt, length: i.seconds ? length(i.seconds) : '', plot: [why(i), i.description].filter(Boolean).join('. ') }), ...(i.poster === false && { noPoster: true }), ...(i.added && { added: i.added }) })
// Stremio shows these while you browse a row, before a title is opened. Fields it cannot fill are left out.
const preview = i => i.kind === 'film'
  ? { id: i.id, type: 'movie', name: i.title, releaseInfo: String(i.year || ''), genres: i.genres, poster: `https://images.metahub.space/poster/small/${i.id}/img`, posterShape: 'poster', imdbRating: score(i), runtime: i.runtime ? `${i.runtime} min` : undefined, description: i.plot || undefined, director: i.director, cast: i.cast, background: i.background, logo: i.logo }
  : { id: i.id, type: 'channel', name: i.title, poster: `https://i.ytimg.com/vi/${i.yt}/hqdefault.jpg`, posterShape: 'landscape', ...(i.seconds && { runtime: length(i.seconds) }), description: [why(i), i.description].filter(Boolean).join('\n\n') }
// What a row or source holds, in a few figures for the portal
const common = (l, n, least) => { const c = {}; for (const x of l) c[x] = (c[x] || 0) + 1; return Object.entries(c).filter(x => x[1] >= least).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]) }
const middle = l => l.sort((a, b) => a - b)[l.length >> 1]
const facts = (items, taken) => {
  const rated = items.filter(i => i.kind === 'film' && i.votes), years = items.map(i => i.year).filter(Boolean), secs = items.map(i => i.seconds).filter(Boolean)
  const seen = items.filter(i => i.poster !== false), covers = [...seen.filter(i => !taken.has(i.id)), ...seen.filter(i => taken.has(i.id))].slice(0, 6); covers.slice(0, 4).forEach(i => taken.add(i.id))
  return { covers: covers.map(i => tile(i).img), ...(rated.length && { imdb: (rated.reduce((a, i) => a + i.rating, 0) / rated.length).toFixed(1) }), ...(years.length && { years: [Math.min(...years), Math.max(...years)] }), ...(secs.length && { length: length(middle(secs)) }), genres: common(items.flatMap(i => i.genres || []), 3, items.length / 10), countries: common(items.flatMap(i => i.country || []), 3, items.length / 10) }
}
const rowCovers = new Set(), feedCovers = new Set()
const catalogs = [], videos = new Map()
for (const row of rows) {
  const collect = fs => [...new Set(fs.flatMap(f => [...(byFeed[f] || [])]))].map(id => view(id, fs))
  const skip = new Set((row.except || []).flatMap(f => [...(byFeed[f] || [])]))
  let name = row.name, items = collect(row.feeds).filter(i => !skip.has(i.id))
  const standIn = !items.length && !!row.fallback
  if (standIn) { name = row.fallback.name; items = collect(row.fallback.feeds) }
  report.rows[row.id] = { name, items: items.length, standIn, ...(row.off && { off: true }) }
  if (!items.length) continue
  const top = rank(items, day, row).map(x => x.item)
  Object.assign(report.rows[row.id], facts(top, rowCovers))
  // The portal gets every candidate with its raw scores, so its dials can preview a change before publishing
  const place = new Map(items.map((i, n) => [i.id, n]))
  await put(`portal/ranking/${row.id}.json`, rank(items, day, { ...row, limit: 400 }).map(({ item: i, raw }) => ({ ...tile(i), place: place.get(i.id), raw })))
  if (row.off) continue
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
await put('manifest.json', { id: 'community.household.discovery', version: `0.3.${day.replaceAll('-', '')}`, name: 'Kobe Cinema', description: 'Our own rows of films and videos, picked from sources we trust. Video picks: HackerTube, hackertube.org (ODC-By 1.0).', resources: ['catalog', { name: 'meta', types: ['channel'], idPrefixes: ['ytv-'] }, { name: 'stream', types: ['channel'], idPrefixes: ['ytv-'] }], types: ['movie', 'channel'], catalogs })
await put('_headers', '/*\n  Access-Control-Allow-Origin: *\n')
await put('.nojekyll', '')
await cp(new URL('./portal/', import.meta.url), new URL('portal/', out), { recursive: true })
await cp(new URL('./rank.mjs', import.meta.url), new URL('portal/rank.mjs', out)); await cp(new URL('./lib.mjs', import.meta.url), new URL('portal/lib.mjs', out))
for (const [id, m] of Object.entries(past)) if (m?.items?.length) await put(`portal/memory/${id}.json`, m)
for (const [id, ids] of Object.entries(byFeed)) {
  const best = rank([...ids].map(x => view(x, [id])), day, { mix: { quality: 100, agreement: 0, fresh: 100, shuffle: 25 } }).map(x => x.item)
  Object.assign(report.feeds[id], facts(best, feedCovers)); await put(`portal/source/${id}.json`, best.slice(0, 30).map(tile))
}
await put('portal/status.json', { setup, builtAt: new Date().toISOString(), hasYouTubeKey: !!process.env.YOUTUBE_API_KEY, ...report })
await mkdir(new URL('./cache/', import.meta.url), { recursive: true })
await writeFile(new URL('./cache/report.json', import.meta.url), JSON.stringify(report, null, 1))
for (const [k, v] of Object.entries(report.feeds)) console.log(`feed ${k}: ${v.usable}/${v.found} usable${v.error ? ' ERROR ' + v.error : ''}`)
for (const [k, v] of Object.entries(report.rows)) console.log(`row  ${k}: ${v.items} available as "${v.name}"`)
console.log(`${report.noStremioPage.length} films left out: no Stremio page. Details in cache/report.json`)
// A broken source shows up in the portal but must not block the others. Losing every row should.
if (process.env.STRICT && !catalogs.length) { console.error('Not publishing: every row is empty'); process.exitCode = 1 }
