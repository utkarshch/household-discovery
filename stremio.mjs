// Asks Stremio's own catalogue whether a film has a page and a poster. Answers are cached for a week.
import { readFile, writeFile } from 'node:fs/promises'
const file = new URL('./cache/stremio.json', import.meta.url)
export async function check(ids) {
  const seen = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'))
  const todo = ids.filter(id => !seen[id] || Date.now() - seen[id].at > 7 * 864e5)
  let n = 0
  await Promise.all(Array.from({ length: 24 }, async () => {
    while (n < todo.length) {
      const id = todo[n++]
      try {
        const o = { signal: AbortSignal.timeout(15000) }
        const [m, p] = await Promise.all([fetch(`https://v3-cinemeta.strem.io/meta/movie/${id}.json`, o).then(r => r.json()).catch(() => ({})), fetch(`https://images.metahub.space/poster/small/${id}/img`, { ...o, method: 'HEAD' })])
        seen[id] = { page: !!m.meta?.name, poster: p.ok, at: Date.now() }
        if (n % 200 === 0) await writeFile(file, JSON.stringify(seen))
      } catch { /* leave unknown; ask again next time */ }
    }
  }))
  await writeFile(file, JSON.stringify(seen))
  return seen
}
