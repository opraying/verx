// The trial app in a folder of somebody's site, as `/docs/`: its links lead there, by the app and without it. `scripts/web.py test`. Arguments: the folder of the app, and one for pictures.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { helpers, open, run, sleep } from './browser.mjs'

const [, , folder, scratch] = process.argv, TYPES = { js: 'text/javascript', wasm: 'application/wasm', html: 'text/html', json: 'application/json' }
const strays = [], server = createServer((q, a) => {
  const path = q.url.split('?')[0], n = path.slice(6), name = n.split('/').pop().includes('.') ? n : 'index.html'
  if (!path.startsWith('/docs/')) { strays.push(path); a.writeHead(404); a.end('not of this app'); return }
  if (!existsSync(folder + '/' + name)) { a.writeHead(404); a.end(); return }
  const data = readFileSync(folder + '/' + name), type = TYPES[name.split('.').pop()] ?? 'application/octet-stream'
  a.writeHead(200, { 'Content-Type': type }); a.end(name === 'index.html' ? data.toString().replace(/((?:src|href)=")\/(?!docs\/)/g, '$1/docs/') : data)
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const site = `http://localhost:${server.address().port}`, b = await open(site + '/docs/notes', scratch), { js, press, until } = b
const link = "document.querySelector('#app a[href*=\"notes/2\"]')", at = async (path, title) => { await until(`location.pathname === '${path}' && document.title === '${title}'`, path); await sleep(450) }
await run(b, {
  async 'a link leads below the folder of the app, also in a window of its own'() {
    await at('/docs/notes', 'Notes'); await until(link)
    assert.equal(await js(link + '.href'), site + '/docs/notes/2')
    await js('window.same = true; 0'); await press(link); await at('/docs/notes/2', 'Note 2'); assert(await js('window.same'), 'it was loaded again')
    await js('history.back()'); await at('/docs/notes', 'Notes'); assert(await js('window.same'))
    await b.tell('Page.navigate', { url: site + '/docs/notes/2' }); await until('!window.same && window.ui_web'); await at('/docs/notes/2', 'Note 2')
    assert.deepEqual(strays.filter(p => p !== '/favicon.ico'), [])
  },
}, scratch)
