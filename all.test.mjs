import { test } from 'node:test'
import assert from 'node:assert/strict'
import { variants } from './lib.mjs'
import { choose, passes } from './imdb.mjs'
import { rank } from './rank.mjs'
import { classify } from './signals.mjs'
import { parse as experimenta } from './feeds/experimenta.mjs'
import { parse as bfi } from './feeds/bfi.mjs'
import { parse as ht } from './feeds/hackertube.mjs'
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
test('HackerTube sorts by score and drops bad ids', () => assert.deepEqual(ht('{"vid":"aaaaaaaaaaa","title":"A","score":1}\n{"vid":"bbbbbbbbbbb","title":"B","score":2}\n{"vid":"x","title":"C"}').map(v => v.title), ['B', 'A']))
test('ranking is stable within a day, capped per feed, posterless last', () => {
  const I = Array.from({ length: 30 }, (_, n) => ({ id: 't' + n, kind: 'film', votes: n, poster: n !== 0, sources: [{ feed: n % 2 ? 'x' : 'y', trust: 1 }] }))
  assert.deepEqual(rank(I, 'd1'), rank(I, 'd1')); assert.notDeepEqual(rank(I, 'd1'), rank(I, 'd2'))
  assert.equal(rank(I, 'd1').at(-1).id, 't0'); assert.equal(rank(I, 'd1', { maxPerFeed: 3 }).length, 6)
})
test('filters', () => { const f = { types: ['short'], genre: 'Documentary', maxRuntime: 40 }; assert.ok(passes({ type: 'short', genres: ['Documentary'], runtime: 20, rating: 8, votes: 5 }, f)); assert.ok(!passes({ type: 'short', genres: ['Documentary'], runtime: 0, rating: 8, votes: 5 }, f)) })
test('Stremio signals', () => {
  const now = Date.parse('2026-12-27'), s = (o, d) => ({ state: { duration: 100, lastWatched: d, ...o } })
  assert.equal(classify(s({ timeOffset: 80 }, '2026-12-26'), now), 'watched'); assert.equal(classify(s({ timeOffset: 20 }, '2026-12-26'), now), 'in progress'); assert.equal(classify(s({ timeOffset: 20 }, '2026-11-01'), now), 'dropped')
})
