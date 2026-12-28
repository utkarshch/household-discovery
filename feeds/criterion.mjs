// Films carried by the Criterion Collection, from Wikidata (CC0)
import { UA } from '../lib.mjs'
export default async () => {
  const query = 'SELECT DISTINCT ?i WHERE { ?f wdt:P9584 []; wdt:P345 ?i. FILTER(STRSTARTS(?i, "tt")) }'
  const r = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'user-agent': UA, accept: 'application/sparql-results+json' }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(50000) })
  if (!r.ok) throw new Error(`Wikidata answered with error ${r.status}`)
  return (await r.json()).results.bindings.map(b => ({ imdb: b.i.value, kind: 'film' }))
}
