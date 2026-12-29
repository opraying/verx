// How long the store of a page takes. In any browser of this machine: `node scripts/web/speed.mjs` says an address, which measures by itself when it is opened and shows what it found; Ctrl-C ends it.
// `node scripts/web/speed.mjs chrome`: once in a Chrome without a window (`WITHOUT=new` too). What else runs on the machine is in the numbers.
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { open, sleep } from './browser.mjs'

const work = execFileSync('bun', ['build', fileURLToPath(new URL('speed/work.ts', import.meta.url)), '--target=browser']), PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Speed of the store</title>
<pre id="said" style="white-space: pre-wrap">Measuring. This takes some seconds.</pre>
<script>new Worker('/work.js', { type: 'module' }).onmessage = e => { window.said_ = e.data; said.textContent = JSON.stringify(e.data, null, 2) }</script>`
const server = createServer((q, a) => { const js = q.url === '/work.js'; a.writeHead(200, { 'Content-Type': js ? 'text/javascript' : 'text/html', 'Cache-Control': 'no-store' }); a.end(js ? work : PAGE) })
await new Promise(done => server.listen(0, '127.0.0.1', done))
const url = `http://localhost:${server.address().port}/`
if (process.argv[2] !== 'chrome') console.log(url)
else {
  const b = await open(url, '.scratch/web/test')
  try { for (let i = 0; i < 1200 && !await b.js('!!window.said_'); i++) await sleep(100); console.log(await b.js('said.textContent')) } finally { await b.close(); server.close() }
}
