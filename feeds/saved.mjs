// A list kept in data/snapshots/<feed id>.json, for sources that rarely change or refuse automated visits
import { readFile } from 'node:fs/promises'
export default async (feed, id) => JSON.parse(await readFile(new URL(`../data/snapshots/${id}.json`, import.meta.url), 'utf8'))
