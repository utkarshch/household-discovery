// Asks Stremio's own catalogue whether a film has a page and a poster, and what its page says. Answers are cached for a week.
import { readFile, writeFile } from 'node:fs/promises'
const file = new URL('./cache/stremio.json', import.meta.url)
export async function check(ids) {
  const seen = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'))
  const todo = ids.filter(id => seen[id]?.v !== 2 || Date.now() - seen[id].at > 7 * 864e5)
  let n = 0
  await Promise.all(Array.from({ length: 24 }, async () => {
    while (n < todo.length) {
      const id = todo[n++]
      try {
        const o = { signal: AbortSignal.timeout(15000) }
        const [m, p] = await Promise.all([fetch(`https://v3-cinemeta.strem.io/meta/movie/${id}.json`, o).then(r => r.json()).catch(() => ({})), fetch(`https://images.metahub.space/poster/small/${id}/img`, { ...o, method: 'HEAD' })])
        const f = m.meta || {}, list = x => [x || []].flat().filter(Boolean).slice(0, 3)
        seen[id] = { v: 2, page: !!f.name, poster: p.ok, at: Date.now(), plot: (f.description || '').trim().slice(0, 600), director: list(f.director), cast: list(f.cast), country: (f.country || '').split(',').map(c => c.trim()).filter(Boolean).slice(0, 3), runtime: parseInt(f.runtime) || 0, background: f.background, logo: f.logo }
        if (n % 200 === 0) await writeFile(file, JSON.stringify(seen))
      } catch { /* leave unknown; ask again next time */ }
    }
  }))
  await writeFile(file, JSON.stringify(seen))
  return seen
}
