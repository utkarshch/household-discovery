export const ytId = u => (u || '').match(/(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([\w-]{11})/)?.[1]
export default async () => {
  const r = await fetch('https://hn.algolia.com/api/v1/search?query=youtube.com&restrictSearchableAttributes=url&tags=story&numericFilters=points%3E300&hitsPerPage=100')
  if (!r.ok) throw new Error(`Hacker News search: ${r.status}`)
  return (await r.json()).hits.filter(h => ytId(h.url))
    .map(h => ({ yt: ytId(h.url), title: h.title.replace(/\s*\[video\]/i, ''), kind: 'video', reason: `${h.points} points on Hacker News` }))
}
