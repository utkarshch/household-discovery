import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('./dist/', import.meta.url)), port = process.env.PORT || 7000
http.createServer(async (q, s) => {
  s.setHeader('Access-Control-Allow-Origin', '*')
  try {
    const p = normalize(decodeURIComponent(q.url.split('?')[0])), f = join(root, p)
    if (!f.startsWith(root)) throw 0
    const b = await readFile(f); s.setHeader('content-type', 'application/json; charset=utf-8'); s.end(b)
  } catch { s.statusCode = 404; s.end('{}') }
}).listen(port, () => console.log(`http://127.0.0.1:${port}/manifest.json`))
