import { test } from 'node:test'
import assert from 'node:assert/strict'
import { variants } from './lib.mjs'
import { choose, passes } from './imdb.mjs'
import { rank, score } from './rank.mjs'
import { classify } from './signals.mjs'
import { parse as experimenta } from './feeds/experimenta.mjs'
import { parse as bfi } from './feeds/bfi.mjs'
import { parse as ht, detail } from './feeds/hackertube.mjs'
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
test('ranking is stable within a day, ignores obscurity, and puts missing posters last', () => {
  const I = Array.from({ length: 30 }, (_, n) => ({ id: 't' + n, kind: 'film', rating: 7, votes: n, poster: n !== 0, sources: [{}] }))
  assert.deepEqual(rank(I, 'd1'), rank(I, 'd1')); assert.notDeepEqual(rank(I, 'd1'), rank(I, 'd2')); assert.equal(rank(I, 'd1').at(-1).id, 't0')
  assert.equal(score({ ...I[1], votes: 5 }, 'd'), score({ ...I[1], votes: 500000 }, 'd'))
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
