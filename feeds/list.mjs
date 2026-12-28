// Titles pasted into the portal, one per line: "Title (Year)", "Title, Year" or an IMDb link
import { fromLines } from './page.mjs'
export default async feed => fromLines((feed.text || '').split('\n'))
