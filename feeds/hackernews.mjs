import { withLengths, length } from '../youtube.mjs'
export const ytId = u => (u || '').match(/(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([\w-]{11})/)?.[1]
const month = s => new Date(s * 1000).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
export const detail = v => [v.seconds && length(v.seconds), `${v.points} points on Hacker News`, month(v.at)].filter(Boolean).join(' · ')
export default async function (feed) {
  const key = process.env.YOUTUBE_API_KEY
  if (feed.minSeconds && !key) throw new Error('needs YOUTUBE_API_KEY to know video lengths')
  const since = feed.days ? `,created_at_i>${Math.floor(Date.now() / 1000) - feed.days * 86400}` : ''
  const r = await fetch('https://hn.algolia.com/api/v1/search_by_date?' + new URLSearchParams({ query: 'youtube.com', restrictSearchableAttributes: 'url', tags: 'story', hitsPerPage: 1000, numericFilters: `points>=${feed.minPoints}${since}` }))
  if (!r.ok) throw new Error(`Hacker News search said ${r.status}`)
  const best = new Map() // the same video is often posted again: keep its best showing
  for (const h of (await r.json()).hits) {
    const yt = ytId(h.url)
    if (yt && !(best.get(yt)?.points >= h.points)) best.set(yt, { yt, title: h.title.replace(/\s*\[video\]/i, ''), points: h.points, at: h.created_at_i, kind: 'video' })
  }
  let v = [...best.values()].sort((a, b) => b.at - a.at)
  if (key) v = await withLengths(v, key)
  if (feed.minSeconds) v = v.filter(x => x.seconds >= feed.minSeconds)
  return v.map(x => ({ ...x, reason: detail(x) }))
}
