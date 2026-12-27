// Video lengths from the official YouTube Data API. Needs a free key in YOUTUBE_API_KEY.
export const seconds = d => { const m = (d || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || []; return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) }
export const length = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min` : `${s} sec`
const seen = new Map()
// Returns the videos that still exist and can play inside Stremio, each with its length in seconds
export async function withLengths(videos, key = process.env.YOUTUBE_API_KEY) {
  const need = [...new Set(videos.map(v => v.yt))].filter(id => !seen.has(id))
  for (let i = 0; i < need.length; i += 50) {
    const ids = need.slice(i, i + 50)
    const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails,status&id=${ids}`, { headers: { 'x-goog-api-key': key } })
    if (!r.ok) throw new Error(`YouTube API said ${r.status}`)
    for (const id of ids) seen.set(id, null)
    for (const v of (await r.json()).items) if (v.status.embeddable) seen.set(v.id, seconds(v.contentDetails.duration))
  }
  return videos.filter(v => seen.get(v.yt)).map(v => ({ ...v, seconds: seen.get(v.yt) }))
}
