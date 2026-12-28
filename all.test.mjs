import { test } from 'node:test'
import assert from 'node:assert/strict'
import { variants } from './lib.mjs'
import { choose, passes } from './imdb.mjs'
import { rank } from './rank.mjs'
import { classify } from './signals.mjs'
import { parse as experimenta } from './feeds/experimenta.mjs'
import { parse as bfi } from './feeds/bfi.mjs'
import { parse as ht, detail, fits } from './feeds/hackertube.mjs'
const T = (imdb, year, runtime, votes = 10) => ({ imdb, year, runtime, votes })
test('matching refuses to guess', () => {
  assert.equal(choose({ year: 2000, runtime: 10 }, [T('a', 2000, 95)]), null)
  assert.equal(choose({ year: 2000 }, [T('a', 2000, 90), T('b', 2000, 80)]), null)
  assert.equal(choose({ year: 2000 }, [T('a', 2000, 90, 900), T('b', 2000, 80)]).imdb, 'a')
  assert.equal(choose({ year: 2000, runtime: 15 }, [T('a', 2000, 95), T('b', 2001, 16)]).imdb, 'b')
  assert.equal(choose({ year: 2000 }, [T('a', 1970, 90)]), null)
})
test('alternate titles match', () => assert.ok(variants('Mi aporte (My contribution)').includes('my contribution')))
test('festival pages parse', () => assert.deepEqual(experimenta('<p>Traces</p><p>آثار</p><p>Chantal Partamian, 2023, Lebanon/Canada, Digital, Colour, Sound, 8.45’</p>')[0], { title: 'Traces', year: 2023, director: 'Chantal Partamian', runtime: 8, kind: 'film' }))
test('BFI page parses', () => assert.equal(bfi('<h2>4. Carmen (1915)</h2><p>Cecil B. DeMille, USA</p><p>Text</p><p>Chosen by X</p>')[0].reason, 'Chosen by X'))
test('HackerTube sorts by score, drops bad ids and says who recommended it', () => {
  const v = ht('{"vid":"aaaaaaaaaaa","title":"A","score":1}\n{"vid":"bbbbbbbbbbb","title":"B","score":2,"channel":"C","hn":{"recommenders":17}}\n{"vid":"x","title":"C"}')
  assert.deepEqual(v.map(x => x.title), ['B', 'A']); assert.equal(detail({ ...v[0], seconds: 4320 }), '1 h 12 min · 17 people on Hacker News recommended it · C')
})
const films = (n, o = {}) => Array.from({ length: n }, (_, i) => ({ id: 't' + i, kind: 'film', rating: 7, votes: i, sources: [{}], ...o }))
const order = r => r.map(x => x.item.id)
test('ranking is stable within a day, ignores obscurity, and puts missing posters last', () => {
  const I = films(30); I[0].poster = false
  assert.deepEqual(order(rank(I, '2026-12-28')), order(rank(I, '2026-12-28'))); assert.notDeepEqual(order(rank(I, '2026-12-28')), order(rank(I, '2026-12-29')))
  assert.equal(order(rank(I, '2026-12-28')).at(-1), 't0')
  const [a, b] = [5, 500000].map(votes => rank([{ ...I[1], votes }], '2026-12-28')[0].total); assert.equal(a, b)
})
test('the dials do what they say', () => {
  const day = '2026-12-28', only = k => ({ mix: { quality: 0, agreement: 0, fresh: 0, shuffle: 0, [k]: 100 } })
  const I = films(4); I[1].rating = 8.4; I[2].sources = [{}, {}, {}]; I[3].added = day
  assert.equal(order(rank(I, day, only('quality')))[0], 't1'); assert.equal(order(rank(I, day, only('agreement')))[0], 't2'); assert.equal(order(rank(I, day, only('fresh')))[0], 't3')
  assert.deepEqual(order(rank(I, day, { order: 'source' })), ['t0', 't1', 't2', 't3'])
  const r = rank(I, day)[0]; assert.ok(Math.abs(Object.values(r.points).reduce((x, y) => x + y, 0) - r.total) < 0.11)
  assert.equal(rank(I, day, { mix: { quality: 0, agreement: 0, fresh: 0, shuffle: 0 } })[0].total, 0)
})
test('filters', () => { const f = { types: ['short'], genre: 'Documentary', maxRuntime: 40 }; assert.ok(passes({ type: 'short', genres: ['Documentary'], runtime: 20, rating: 8, votes: 5 }, f)); assert.ok(!passes({ type: 'short', genres: ['Documentary'], runtime: 0, rating: 8, votes: 5 }, f)) })
test('Stremio signals', () => {
  const now = Date.parse('2026-12-27'), s = (o, d) => ({ state: { duration: 100, lastWatched: d, ...o } })
  assert.equal(classify(s({ timeOffset: 80 }, '2026-12-26'), now), 'watched'); assert.equal(classify(s({ timeOffset: 20 }, '2026-12-26'), now), 'in progress'); assert.equal(classify(s({ timeOffset: 20 }, '2026-11-01'), now), 'dropped')
})

import hn from './feeds/hackernews.mjs'
import { seconds, length } from './youtube.mjs'
test('video lengths read naturally', () => { assert.equal(seconds('PT1H2M3S'), 3723); assert.equal(length(3723), '1 h 2 min'); assert.equal(length(754), '12 min'); assert.equal(length(45), '45 sec') })
test('Hacker News rows show length and points, and longs are over an hour', async t => {
  const hit = (id, points) => ({ url: `https://www.youtube.com/watch?v=${id}`, title: id + ' [video]', points, created_at_i: 1766000000 })
  const long = 'L'.repeat(11), short = 'S'.repeat(11), gone = 'G'.repeat(11)
  const video = (id, duration, embeddable = true) => ({ id, contentDetails: { duration }, status: { embeddable } })
  t.mock.method(globalThis, 'fetch', async u => ({ ok: true, json: async () => String(u).includes('algolia') ? { hits: [hit(long, 90), hit(long, 200), hit(short, 80), hit(gone, 70)] } : { items: [video(long, 'PT1H5M'), video(short, 'PT9M')] } }))
  process.env.YOUTUBE_API_KEY = 'test'
  try {
    assert.deepEqual((await hn({ minPoints: 50 })).map(v => v.yt).sort(), [long, short])
    const [v, ...rest] = await hn({ minPoints: 50, minSeconds: 3600 })
    assert.equal(rest.length, 0); assert.match(v.reason, /^1 h 5 min · 200 points on Hacker News · Dec 2025$/)
  } finally { delete process.env.YOUTUBE_API_KEY }
  await assert.rejects(hn({ minPoints: 50, minSeconds: 3600 }), /YOUTUBE_API_KEY/)
})

import { parse as page, fromLines, allowed } from './feeds/page.mjs'
test('pasted lists accept the usual ways of writing a film', () => assert.deepEqual(
  fromLines(['1. Stalker (1979)', '“Udaan”, 2010', '- Dogtooth (Yorgos Lanthimos, 2009) is great', 'https://www.imdb.com/title/tt0118694/', 'Bin-jip [3-Iron] (2004)', 'Stalker (1979)', 'Read more in 2019 issue', '']).map(f => f.imdb || `${f.title}|${f.year}`),
  ['Stalker|1979', 'Udaan|2010', 'Dogtooth|2009', 'tt0118694', 'Bin-jip (3-Iron)|2004']))
test('web pages prefer IMDb links when they cover the list', () => {
  assert.deepEqual(page('<a href="https://www.imdb.com/title/tt0118694/">x</a><a href="https://www.imdb.com/title/tt0079944/">y</a><h2>One Film (2001)</h2>').map(x => x.imdb), ['tt0118694', 'tt0079944'])
  assert.equal(page('<h2>1. One Film (2001)</h2><h2>2. Two Film (2002)</h2>').length, 2)
})
test('robots rules are followed', () => {
  const r = 'User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /private/ok\nDisallow: /*.pdf'
  assert.ok(allowed(r, '/lists')); assert.ok(!allowed(r, '/private/x')); assert.ok(allowed(r, '/private/ok')); assert.ok(!allowed(r, '/a/b.pdf')); assert.ok(allowed('', '/x')); assert.ok(!allowed('User-agent: *\nDisallow: /', '/x'))
})

import { links } from './feeds/wikipedia.mjs'
test('Wikipedia tables give film articles with their award year', () => {
  const row = (y, t, a = '') => `<tr ${a}><td>${y}</td><td><i><a href="/wiki/${t}" title="x">x</a></i></td><td><a href="/wiki/Some_Director">d</a></td></tr>`
  const html = `<p><i><a href="/wiki/In_Prose">x</a></i></p><table class="wikitable">${row(1979, 'Stalker_(1979_film)', 'style="background:#FAEB86"')}${row('', 'P%C4%81ka%3A_Two')}</table><table class="navbox"><i><a href="/wiki/Nav">x</a></i></table>`
  assert.deepEqual([...links(html)], [['Stalker (1979 film)', '1979'], ['Pāka: Two', '1979']])
  assert.deepEqual([...links(html, { winners: true }).keys()], ['Stalker (1979 film)'])
  assert.deepEqual([...links(html, { all: true }).keys()], ['In Prose', 'Stalker (1979 film)', 'Pāka: Two'])
})
test('dates are not films and review labels are dropped', () => assert.deepEqual(fromLines(['December 14, 2026', 'Updated: Dec 3, 2026', 'CAPSULE: GANDAHAR (1987)', '2001: A Space Odyssey (1968)']).map(f => f.title), ['GANDAHAR', '2001: A Space Odyssey']))

test('videos are split by length with no overlap and no gap', () => {
  const rows = [{ maxMinutes: 30 }, { minMinutes: 30, maxMinutes: 60 }, { minMinutes: 60 }]
  for (const s of [40, 1799, 1800, 3599, 3600, 9000]) assert.equal(rows.filter(r => fits(s, r)).length, 1)
  assert.ok(fits(5, {}))
})
