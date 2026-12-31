// `node reader.mjs FOLDER SCRATCH`: the Reader as a web page, with a server here in place of its own: what it keeps lies in the browser, for all its tabs, and is there when the server has nothing.
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { helpers, open, run, sleep } from './browser.mjs'

const [, , folder, scratch] = process.argv, TYPES = { js: 'text/javascript', wasm: 'application/wasm', html: 'text/html', json: 'application/json' }
const now = Math.floor(Date.now() / 1000), story = id => ({ id, title: `Story ${id}`, by: 'ann', points: id, comments: 1, at: now - 60, url: `https://example.com/${id}`, words: '' })
let away = false
const asked = [], server = createServer((q, a) => {
  const { pathname, searchParams } = new URL(q.url, 'http://x'), tell = (type, said) => { a.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }); a.end(said) }
  const thread = /^\/threads\/(\d+)$/.exec(pathname)
  if (pathname === '/lists' || thread) {
    asked.push(q.url)
    if (away) { a.writeHead(502, { 'Content-Type': 'application/json' }); return a.end('{}') }
    const id = Number(thread?.[1])
    return tell(TYPES.json, JSON.stringify(thread ? { thread: { story: story(id), comments: [{ id: id + 100, depth: 0, by: 'bob', at: now - 30, words: `Words on ${id}` }] }, at: 0, old: false }
      : { stories: searchParams.get('name') === 'top' ? [1, 2, 3].map(story) : [], at: 0, old: false }))
  }
  // As `FRONTS` of apps/reader/cmd/server has them.
  const name = /^\/($|stories$|stories\/[^/]+$|settings$)/.test(pathname) ? '/index.html' : pathname
  if (!existsSync(folder + name)) { a.writeHead(404); return a.end() }
  tell(TYPES[name.split('.').pop()] ?? 'application/octet-stream', readFileSync(folder + name))
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const url = `http://localhost:${server.address().port}`, b = await open(url + '/', scratch), { button } = helpers(b)
const says = words => `document.querySelector('#app')?.textContent.includes(${JSON.stringify(words)})`
const row = id => `[...document.querySelectorAll('#app button, #app [role=button]')].find(e => e.textContent.startsWith('Story ${id}'))`
/** What is read and what is kept is shown at once, and written after that. */
const written = async (name, is) => b.until(`(async () => { let at = await navigator.storage.getDirectory(); for (const name of ['blood', null, 'store']) { if (name) at = await at.getDirectoryHandle(name); else for await (const d of at.values()) { at = d; break } }
  const all = []; for await (const name of at.keys()) all.push(name); return all.includes('${name}.v') === ${is} && !all.includes('${name}.v.n') })()`, `${name} is ${is ? '' : 'not '}written`)
const kept = (id, is) => written('kept%2F' + id, is), read = id => written('thread%2F' + id, true)
/** `at`: the address that the page then has. */
const go = async (page, path, at = path) => { await page.js('window.before = true'); await page.tell('Page.navigate', { url: url + path }); await page.until(`!window.before && location.pathname === ${JSON.stringify(at)} && window.ui_web?.page.tree`) }

await run(b, {
  async 'the news come from the server that the page is from'() {
    await b.until(says('Story 3'))
    assert.ok(asked.includes('/lists?name=top'), asked.join())
    // Three rows do not fill it, and begin at its top.
    assert.deepEqual(await b.js(`(e => [e.getBoundingClientRect().y - e.closest('.scroll').getBoundingClientRect().y])(${row(1)})`), [0])
  },
  async 'a story has an address, and the browser goes back from it'() {
    await b.press(row(1)); await b.until(says('Words on 1')); await read(1)
    assert.equal(await b.js('location.pathname'), '/stories/1')
    await b.js('history.back()'); await b.until(`!${says('Words on 1')} && location.pathname !== '/stories/1'`)
    await go(b, '/stories/2'); await b.until(says('Words on 2'))
  },
  async 'what is kept is there the next time'() {
    await b.press(button('Keep')); await b.until(button('Do not keep')); await kept(2, true)
    await go(b, '/stories/2'); await b.until(button('Do not keep'))
  },
  async 'two tabs keep in the same place, and neither takes away what is of the other'() {
    const other = await b.tab(url + '/stories/3', { beside: true })
    await other.until(says('Words on 3')); await other.press(button('Keep')); await other.until(button('Do not keep')); await kept(3, true)
    await other.leave()
    await b.press(button('Do not keep')); await b.until(button('Keep')); await kept(2, false); await b.press(button('Keep')); await b.until(button('Do not keep')); await kept(2, true)
    await go(b, '/settings'); await b.until(says('2 stories are kept'))
  },
  async 'a tab that writes for long keeps no other from showing what it reads, nor is that lost'() {
    await b.js("navigator.storage.getDirectory().then(d => d.getDirectoryHandle('blood')).then(async d => { for await (const name of d.keys()) { void navigator.locks.request('blood/' + name, () => new Promise(go => { window.let_go = go })); break } })")
    await b.until('window.let_go')
    const other = await b.tab(url + '/stories/5', { beside: true })
    await other.until(says('Words on 5')); await other.press(button('Keep')); await other.until(button('Do not keep'))
    // More of them than there is work at a time.
    for (const id of [3, 2, 1, 3]) { await other.press(row(id)); await other.until(says('Words on ' + id)) }
    await written('thread%2F5', false); await kept(5, false)
    await b.js('let_go()'); await kept(5, true); await read(5); await read(3)
    await other.leave()
    await go(b, '/settings'); await b.until(says('3 stories are kept'))
  },
  async 'dark and light are those of the system, also when that changes, until one of them is chosen'() {
    const system = value => b.tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] }), dark = "document.documentElement.classList.contains('dark') && document.documentElement.style.colorScheme === 'dark'"
    const light = "!document.documentElement.classList.contains('dark') && document.documentElement.style.colorScheme === 'light'"
    const choose = async what => b.press(`[...document.querySelectorAll('#app *')].findLast(e => e.textContent.trim() === ${JSON.stringify(what)})`)
    await go(b, '/settings'); await b.until(says('As the system'))
    try {
      for (const now of ['light', 'dark', 'light']) { await system(now); await b.until(now === 'dark' ? dark : light, now) }
      await choose('Dark'); await b.until(dark); await system('dark'); await system('light'); await sleep(200); assert.equal(await b.js(dark), true)
      await choose('As the system'); await b.until(light)
    } finally { await b.tell('Emulation.setEmulatedMedia', { features: [] }) }
    await go(b, '/', '/stories'); await b.until(says('Story 3'))
  },
  async 'without news from the server there is what was read before'() {
    away = true
    await go(b, '/stories/1'); await b.until(says('Words on 1')); await b.until(says('This is how it was before.'))
    await go(b, '/', '/stories'); await b.until(says('Story 3')); await b.until(says('This is how it was before.'))
    await sleep(100)
    b.logs.splice(0, b.logs.length, ...b.logs.filter(l => !/status of 502/.test(l)))
  },
  async 'and then it has some again'() {
    away = false
    await b.press(button('Try again')); await b.until(`!${says('This is how it was before.')}`); await b.until(says('Story 3'))
  },
}, scratch)
