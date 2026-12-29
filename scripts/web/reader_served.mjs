// `node reader_served.mjs FILLS SERVER FOLDER SCRATCH`: the page of the Reader from its real server, apps/reader/cmd/server with READER_PAGES: its rules for what a page may do, its packed files, its addresses.
// That server asks nobody but Hacker News, and no address of this machine. So FILLS, e2e/reader_hosts, asks one of ours first and keeps what it hears, and the server then has all of it already. Nothing leaves this machine.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { helpers, open, run, sleep } from './browser.mjs'

const [, , fills, program, folder, scratch] = process.argv, now = Math.floor(Date.now() / 1000), at = mkdtempSync(scratch + '/served-'), db = at + '/news.db'
const news = createServer((q, a) => {
  const id = Number(/\/items\/(\d+)$/.exec(q.url)?.[1]), of = id => ({ author: 'ann', points: id, created_at_i: now - 60, title: `Story ${id}`, url: `https://example.com/${id}` })
  a.writeHead(200, { 'Content-Type': 'application/json' })
  a.end(JSON.stringify(id ? { id, text: null, ...of(id), children: [{ id: id + 100, author: 'bob', points: null, title: null, url: null, created_at_i: now - 30, text: `Words on ${id}`, children: [] }] }
    : { hits: [1, 2, 3].map(id => ({ objectID: String(id), num_comments: 1, story_text: null, ...of(id) })) }))
})
const listens = s => new Promise(done => s.listen(0, '127.0.0.1', () => done(s.address().port)))
const free = async () => { const s = createServer(), port = await listens(s); await new Promise(done => s.close(done)); return port }
let last
/** Starts it, and waits until it answers. */
async function start(program, more) {
  const port = await free(), p = last = spawn(program, [], { env: { ...process.env, READER_DB: db, READER_PORT: String(port), ...more }, stdio: ['ignore', 'pipe', 'pipe'] }), url = `http://127.0.0.1:${port}`
  const ended = new Promise(done => p.on('exit', done))
  let said = ''
  for (const s of [p.stdout, p.stderr]) s.on('data', d => { said = (said + d).slice(-4000) })
  for (let i = 0; ; i++) {
    if (p.exitCode !== null || i > 200) throw new Error(`${program} does not answer\n${said}`)
    if (await fetch(url + '/lists?name=top').then(r => r.text().then(() => r.ok), () => false)) break
    await sleep(50)
  }
  return { url, stop: async () => { p.kill(); await ended } }
}
process.on('exit', () => { last?.kill(); rmSync(at, { recursive: true, force: true }) })

const first = await start(fills, { FAKE: `http://127.0.0.1:${await listens(news)}` })
for (const path of ['/lists?name=top', '/threads/1', '/threads/2', '/threads/3']) assert.equal((await fetch(first.url + path)).status, 200, path)
await first.stop(); news.close(); news.closeAllConnections()
const DAY = '86400', { url, stop } = await start(program, { READER_PAGES: folder, READER_LIST_SECONDS: DAY, READER_THREAD_SECONDS: DAY })
const b = await open(url + '/', scratch), { button } = helpers(b)
const says = words => `document.querySelector('#app')?.textContent.includes(${JSON.stringify(words)})`
const go = async path => { await b.js('window.before = true'); await b.tell('Page.navigate', { url: url + path }); await b.until(`!window.before && location.pathname === ${JSON.stringify(path)} && window.ui_web?.page.tree`) }

await run({ ...b, close: async () => { await b.close(); await stop() } }, {
  async 'the list is there, and a story opens and has an address'() {
    await b.until(says('Story 3'))
    await b.press("[...document.querySelectorAll('#app button, #app [role=button]')].find(e => e.textContent.startsWith('Story 1'))"); await b.until(says('Words on 1'))
    assert.equal(await b.js('location.pathname'), '/stories/1')
  },
  async 'the address of a story leads to it, also when it is loaded again'() {
    await go('/stories/2'); await b.until(says('Words on 2'))
    await b.press(button('Keep')); await b.until(button('Do not keep')); await sleep(500)
    await b.js('window.before = true; location.reload()'); await b.until(`!window.before && ${says('Words on 2')}`)
    await b.until(button('Do not keep'))
  },
  async 'the program is packed, and stays in the browser as long as it is the same'() {
    const all = await b.js("performance.getEntriesByType('resource').map(e => e.name).filter(u => /\\.(wasm|js)(\\?|$)/.test(u))")
    assert.ok(all.length >= 4, all.join())
    for (const u of new Set(all)) {
      const r = await fetch(u, { headers: { 'Accept-Encoding': 'br' } }); await r.arrayBuffer()
      assert.deepEqual([r.status, r.headers.get('content-encoding'), r.headers.get('cache-control')], [200, 'br', 'public, max-age=31536000, immutable'], u)
    }
    const page = await fetch(url + '/stories/3')
    assert.equal(page.headers.get('cache-control'), 'no-cache')
    assert.match(page.headers.get('content-security-policy') ?? '', /default-src 'none'/)
  },
}, scratch)
