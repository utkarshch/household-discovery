import { getText } from '../lib.mjs'
export const parse = html => [...new Set(html.match(/imdb\.com\/title\/(tt\d{7,8})/g) || [])]
  .map(u => ({ imdb: u.split('/').pop(), kind: 'film' }))
export default async feed => parse(await getText(feed.url))
