// The client that Blood makes of a service, in a page, against the real server. From the root:
//   scripts/turn.py python3 scripts/web.py build errands
//   scripts/turn.py blood build errands_server.main -o .scratch/web/errands_server
//   node apps/errands/cmd/guest/page_test.mjs .scratch/web/errands_server .scratch/web/errands .scratch/web/test
// errands_server gives no files, so what stands before it here gives the page and hands on the rest, as the proxy with the TLS does.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { createServer as listener } from 'node:net'
import { helpers, open, run, sleep } from '../../../../scripts/web/browser.mjs'

const [program, app, folder] = process.argv.slice(2)
const port = await new Promise(done => { const s = listener().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
const server = spawn(program, [], { env: { ...process.env, ERRANDS_PORT: String(port) }, stdio: ['ignore', 'ignore', 'inherit'] })
process.on('exit', () => server.kill('SIGKILL'))
const seen = [], KINDS = { wasm: 'application/wasm', js: 'text/javascript', html: 'text/html' }
const front = createServer((q, a) => {
  if (q.url.startsWith('/errands')) {
    seen.push(`${q.method} ${q.url}`)
    const on = request({ host: '127.0.0.1', port, path: q.url, method: q.method, headers: q.headers }, r => { a.writeHead(r.statusCode, r.headers); r.pipe(a) })
    on.on('error', () => { a.writeHead(502); a.end() })
    return q.pipe(on)
  }
  const name = q.url === '/' ? 'index.html' : q.url.slice(1)
  try { const all = readFileSync(`${app}/${name}`); a.writeHead(200, { 'content-type': KINDS[name.split('.').pop()] ?? 'application/octet-stream' }); a.end(all) } catch { a.writeHead(404); a.end() }
})
await new Promise(done => front.listen(0, '127.0.0.1', done))

// One that is there before the page is.
const at = `http://127.0.0.1:${port}/errands`
for (let i = 0; ; i++) { try { await fetch(at); break } catch (e) { if (i > 100) throw e; await sleep(50) } }
assert.equal((await fetch(at, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"text":"milk"}' })).status, 201)

const b = await open(`http://127.0.0.1:${front.address().port}/`, folder), { button } = helpers(b)
const has = words => `document.getElementById('app').innerText.includes(${JSON.stringify(words)})`
await run({ ...b, get logs() { return b.logs.filter(l => !/^Failed to load resource/.test(l)) } }, {
  async 'what the server has is in the page'() { await b.until(has('1 milk')); assert.deepEqual(seen.splice(0), ['GET /errands']) },
  async 'what the page adds, the server has'() {
    await b.press("document.querySelector('#app input')"); await b.tell('Input.insertText', { text: 'stamps' })
    await b.press(button('Add')); await b.until(has('2 stamps'))
    assert.deepEqual(await (await fetch(at)).json(), [{ id: 1, text: 'milk' }, { id: 2, text: 'stamps' }])
  },
  async 'what the server refuses is said with its status'() {
    await b.press("document.querySelector('#app input')"); await b.js('document.activeElement.select()'); await b.tell('Input.insertText', { text: ' ' })
    await b.press(button('Add')); await b.until(has('refused with 400'))
  },
}, folder)
