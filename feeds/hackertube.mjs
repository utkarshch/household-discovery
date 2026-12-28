// Reads the export a person downloads from https://hackertube.org/data (ODC-By 1.0, credit HackerTube).
// The site's robots.txt asks automated clients not to fetch /api/ or /download/, so this never does.
import { readFile } from 'node:fs/promises'
import { withLengths, length } from '../youtube.mjs'
const dir = new URL('../data/hackertube/', import.meta.url)
const people = n => `${n} ${n === 1 ? 'person' : 'people'} on Hacker News recommended it`
export const parse = text => text.split('\n').filter(l => l.trim()).map(l => JSON.parse(l)).map(o => ({
  yt: o.vid, title: o.title, channel: o.channel, description: o.why_hn || o.summary, form: o.content_type,
  people: o.hn?.recommenders || 0, score: o.score || 0, kind: 'video'
})).filter(v => /^[\w-]{11}$/.test(v.yt || '') && v.title).sort((a, b) => b.score - a.score)
// From minMinutes up to, but not including, maxMinutes
export const fits = (seconds, { minMinutes = 0, maxMinutes = Infinity }) => seconds >= minMinutes * 60 && seconds < maxMinutes * 60
export const detail = v => [v.seconds && length(v.seconds), v.people && people(v.people), v.channel].filter(Boolean).join(' · ')

export default async feed => {
  const text = await readFile(new URL('videos.jsonl', dir), 'utf8').catch(() => { throw new Error('data/hackertube/videos.jsonl is missing: download it from hackertube.org/data') })
  const videos = parse(text)
  if (!videos.length) throw new Error('videos.jsonl has no recognisable videos: check its field names against DATA.md')
  const key = process.env.YOUTUBE_API_KEY
  if (feed.minMinutes && !key) throw new Error('Needs YOUTUBE_API_KEY: the export has no video lengths')
  let v = key ? await withLengths(videos, key) : videos
  if (key) v = v.filter(x => fits(x.seconds, feed))
  if (feed.mode === 'lectures') v = v.filter(x => ['lecture', 'course', 'documentary', 'podcast'].includes(x.form))
  return v.map(x => ({ ...x, reason: detail(x) }))
}
