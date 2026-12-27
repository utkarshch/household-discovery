// Read-only check: what does Stremio remember about what the household watched?
// Run with STREMIO_AUTH_KEY set in the environment. Never commit or share that key.
const key = process.env.STREMIO_AUTH_KEY
const DAYS = 14
export function classify(it, now = Date.now()) {
  const s = it.state || {}, done = s.duration ? Math.max(s.timeOffset || 0, s.timeWatched || 0) / s.duration : 0
  if (s.timesWatched > 0 || s.flaggedWatched > 0 || done >= 0.7) return 'watched'
  if (done > 0) return now - Date.parse(s.lastWatched || it._mtime) > DAYS * 864e5 ? 'dropped' : 'in progress'
  return it.removed ? 'opened only' : 'saved'
}
if (process.argv[1]?.endsWith('signals.mjs')) {
  if (!key) { console.error('Set STREMIO_AUTH_KEY first'); process.exit(1) }
  const r = await (await fetch('https://api.strem.io/api/datastoreGet', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ authKey: key, collection: 'libraryItem', ids: [], all: true }) })).json()
  if (r.error) { console.error('Stremio said:', r.error.message); process.exit(1) }
  const n = {}; for (const i of r.result) { const c = classify(i); n[c] = (n[c] || 0) + 1 }
  console.log(`${r.result.length} titles remembered`, n)
}
