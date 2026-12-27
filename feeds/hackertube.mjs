// Reads the export a person downloads from https://hackertube.org/data (ODC-By 1.0, credit HackerTube).
// The site's robots.txt asks automated clients not to fetch /api/ or /download/, so this never does.
import { readFile, writeFile } from 'node:fs/promises'
const dir = new URL('../data/hackertube/', import.meta.url)
const pick = (o, ...k) => { for (const x of k) if (o[x] != null) return o[x] }
export const parse = text => text.split('\n').filter(l => l.trim()).map(l => JSON.parse(l)).map(o => ({
  yt: pick(o, 'vid', 'video_id', 'youtube_id', 'id'), title: pick(o, 'title', 'name'),
  description: pick(o, 'summary', 'description'), reason: pick(o, 'why', 'why_hn_likes_it', 'why_hn'),
  score: Number(pick(o, 'score', 'quality_score', 'quality')) || 0, kind: 'video'
})).filter(v => /^[\w-]{11}$/.test(v.yt || '') && v.title).sort((a, b) => b.score - a.score)

const secs = d => { const m = (d || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || []; return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) }
async function durations(videos) {
  const file = new URL('durations.json', dir)
  const have = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'))
  const need = videos.map(v => v.yt).filter(id => !(id in have))
  const key = process.env.YOUTUBE_API_KEY
  if (need.length && !key) { if (!Object.keys(have).length) throw new Error('Longs needs YOUTUBE_API_KEY: the export has no video lengths'); return have }
  for (let i = 0; i < need.length; i += 50) {
    const ids = need.slice(i, i + 50)
    const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${ids}&key=${key}`)
    if (!r.ok) throw new Error(`YouTube API: ${r.status}`)
    for (const id of ids) have[id] = 0
    for (const v of (await r.json()).items) have[v.id] = secs(v.contentDetails.duration)
  }
  await writeFile(file, JSON.stringify(have))
  return have
}
export default async feed => {
  const text = await readFile(new URL('videos.jsonl', dir), 'utf8').catch(() => { throw new Error('data/hackertube/videos.jsonl is missing: download it from hackertube.org/data') })
  const videos = parse(text)
  if (!videos.length) throw new Error('videos.jsonl has no recognisable videos: check its field names against DATA.md')
  if (feed.mode !== 'longs') return videos.slice(0, 600)
  const d = await durations(videos)
  return videos.filter(v => d[v.yt] > 3600) // HackerTube defines Longs as over 1 hour
}
