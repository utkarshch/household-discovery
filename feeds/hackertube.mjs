// Reads the export a person downloads from https://hackertube.org/data (ODC-By 1.0, credit HackerTube).
// The site's robots.txt asks automated clients not to fetch /api/ or /download/, so this never does.
import { readFile } from 'node:fs/promises'
import { withLengths, length } from '../youtube.mjs'
const dir = new URL('../data/hackertube/', import.meta.url)
const pick = (o, ...k) => { for (const x of k) if (o[x] != null) return o[x] }
export const parse = text => text.split('\n').filter(l => l.trim()).map(l => JSON.parse(l)).map(o => ({
  yt: pick(o, 'vid', 'video_id', 'youtube_id', 'id'), title: pick(o, 'title', 'name'),
  description: pick(o, 'summary', 'description'), reason: pick(o, 'why', 'why_hn_likes_it', 'why_hn'),
  score: Number(pick(o, 'score', 'quality_score', 'quality')) || 0, kind: 'video'
})).filter(v => /^[\w-]{11}$/.test(v.yt || '') && v.title).sort((a, b) => b.score - a.score)

export default async feed => {
  const text = await readFile(new URL('videos.jsonl', dir), 'utf8').catch(() => { throw new Error('data/hackertube/videos.jsonl is missing: download it from hackertube.org/data') })
  const videos = parse(text)
  if (!videos.length) throw new Error('videos.jsonl has no recognisable videos: check its field names against DATA.md')
  const key = process.env.YOUTUBE_API_KEY
  if (feed.mode === 'longs' && !key) throw new Error('Longs needs YOUTUBE_API_KEY: the export has no video lengths')
  const timed = key ? await withLengths(videos, key) : videos
  const label = timed.map(v => v.seconds ? { ...v, reason: [length(v.seconds), v.reason].filter(Boolean).join(' · ') } : v)
  return feed.mode === 'longs' ? label.filter(v => v.seconds > 3600) : label.slice(0, 600) // HackerTube calls over 1 hour "Longs"
}
