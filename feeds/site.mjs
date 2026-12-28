// Watches a site that keeps publishing lists: opens the index, then reads the newest pages that match "follow"
import { read, parse } from './page.mjs'
export default async function ({ url, follow, pages = 12 }) {
  const want = new RegExp(follow), links = [...(await read(url)).matchAll(/href="([^"#?]+)"/g)].flatMap(m => { try { return [new URL(m[1], url)] } catch { return [] } })
  const list = [...new Set(links.filter(u => u.origin === new URL(url).origin && want.test(u.pathname)).map(u => u.href))].slice(0, pages)
  if (!list.length) throw new Error('No lists found on this site')
  const out = []
  for (const page of list) out.push(...parse(await read(page).catch(() => '')))
  return out
}
