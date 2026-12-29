// The gallery, divided by `split.mjs`, when a part is late, never comes, or is of another build.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { open, sleep } from './browser.mjs'

const [, , folder, scratch] = process.argv, TYPES = { js: 'text/javascript', wasm: 'application/wasm', html: 'text/html' }
let half = 'there', kit = 'there', written = false, held = [], asked = [], more = () => {}
const server = createServer(async (q, a) => {
  const n = q.url.split('?')[0].split('/').pop(), name = n.includes('.') ? n : 'index.html'
  const give = () => {
    // Its imports have the name of the first in them: another one is another build.
    let data = existsSync(folder + '/' + name) ? readFileSync(folder + '/' + name) : null
    if (data && half === 'other' && /^app\.\d+\.wasm$/.test(name)) { const id = WebAssembly.Module.imports(new WebAssembly.Module(data)).find(i => i.module !== 'env').module; data = Buffer.from(data.toString('latin1').replaceAll(id, 'f'.repeat(id.length)), 'latin1') }
    a.writeHead(data ? 200 : 404, { 'Content-Type': TYPES[name.split('.').pop()] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }); a.end(data ?? '')
  }
  if (written && !n.includes('.')) { a.writeHead(200, { 'Content-Type': 'text/html' }); a.end(readFileSync(folder + '/' + n + '.html')); return }
  if (half === 'pieces' && q.url === '/button') { const all = readFileSync(folder + '/button.html'), at = Math.floor(all.length * 0.9); a.writeHead(200, { 'Content-Type': 'text/html' }); a.write(all.subarray(0, at)); more = () => a.end(all.subarray(at)); return }
  if (/^web_kit\.\d+\.wasm$/.test(name) && kit === 'away') return q.socket.destroy()
  if (!/^app\.\d+\.wasm$/.test(name)) return give()
  asked.push(name)
  if (half === 'away') return q.socket.destroy()
  // A tenth of a second for each piece, so that it is on its way for about two.
  if (half === 'slow') { const all = readFileSync(folder + '/' + name), n = Math.ceil(all.length / 20); a.writeHead(200, { 'Content-Type': 'application/wasm', 'Cache-Control': 'max-age=60' }); for (let i = 0; i < 20; i++) { a.write(all.subarray(i * n, i * n + n)); await sleep(100) }; return a.end() }
  if (half === 'late') held.push(give); else give()
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const url = `http://localhost:${server.address().port}/`
let bad = 0
/** Each in a browser of its own: nothing is kept from the one before. */
async function test(name, how, f, at = '', wrote = false) {
  half = how; kit = 'there'; written = wrote; held = []; asked = []
  const b = await open(url + at, scratch)
  try { if (!at) await b.until("window.ui_web?.page.tree && document.querySelector('#app').textContent.length > 20", 'the first page'); await f(b); console.log('ok   ' + name) } catch (e) { bad++; console.log(`BAD  ${name}\n     ${e.message}`); await b.shot(`${scratch}/bad-rest.png`) } finally { await b.close() }
}
const here = "document.querySelector('h1')?.textContent", go = at => `setTimeout(() => ui_web.page.history.open('${at}')); 0`
const told = "(document.querySelector('#told')?.textContent ?? '')", said = "(document.querySelector('#ended')?.textContent ?? '')"

await test('the first page stands without the other parts', 'late', async b => { await sleep(300); assert.equal(await b.js(said), '') })
// The tree shares a part with other pages.
for (const [at, title] of [['charts', 'Charts'], ['tree', 'Tree']]) await test(`a page that is opened by its address loads its own part and no other before it stands: ${at}`, 'late', async b => {
  for (let i = 0; i < 100 && !asked.length; i++) await sleep(50)
  await sleep(1000); assert.equal(asked.length, 1, `${asked}`); half = 'there'; held.splice(0).forEach(f => f())
  await b.until(`${here} === '${title}'`); await b.until('ui_web.page.whole')
}, at)
await test('what needs it waits for it, and then goes on', 'late', async b => {
  await b.js(go('/charts')); await sleep(600)
  half = 'there'; held.splice(0).forEach(f => f())
  await b.until(here + " === 'Charts'"); assert.equal(await b.js(said), '')
})
await test('what is wanted while it is on its way is there as soon as it came', 'slow', async b => {
  await b.until('ui_web.page.whole === false'); await sleep(200); const began = Date.now()
  await b.js(go('/charts')); await sleep(100); await b.until(here + " === 'Charts'"); assert(Date.now() - began < 8000, `it stood for ${Date.now() - began} ms`)
})
await test('without a connection the page stands as it was, says why, and goes on when there is one', 'away', async b => {
  const was = await b.js(here)
  await b.js(go('/charts')); await b.until(told + ".includes('there is no connection')")
  assert.equal(await b.js(here), was); assert.equal(await b.js(said), '')
  // What is typed meanwhile stays, and the app hears of it.
  await b.press("document.querySelector('#app input')"); await b.tell('Input.insertText', { text: 'but' }); await sleep(200); await b.tell('Input.insertText', { text: 'ton' }); await sleep(200)
  assert.equal(await b.js("document.querySelector('#app input').value"), 'button')
  half = 'there'; await b.js("dispatchEvent(new Event('online')); 0")
  await b.until(here + " === 'Charts'"); assert.equal(await b.js(told), '')
  await b.until("document.querySelector('#app input').value === 'button' && ![...document.querySelectorAll('#app button, #app a')].some(e => e.textContent.trim() === 'Dashboard')", 'the list that was typed for')
})
await test('without styles that nobody can make yet it is shown all the same, and gets them', 'there', async b => {
  kit = 'away'; await b.reload(); await b.until("window.ui_web?.page.tree")
  const looks = "[...document.querySelectorAll('#app *')].slice(0, 4000).map(e => getComputedStyle(e).cssText.length + getComputedStyle(e).color + getComputedStyle(e).padding).join()"
  await b.js(go('/styles')); await b.until('location.pathname === "/styles" && ' + here); await sleep(1500); const without = await b.js(looks)
  kit = 'there'; await b.js("dispatchEvent(new Event('online')); 0"); await sleep(2000); const later = await b.js(looks)
  await b.reload(); await b.until('location.pathname === "/styles" && ' + here); await sleep(2500)
  assert.equal(await b.js(said), ''); assert(without !== later, 'nothing was missing: this tests nothing'); assert.equal(await b.js(looks) === later, true)
})
await test('it is asked for again until it comes', 'away', async b => {
  await sleep(800); half = 'there'; await b.js("dispatchEvent(new Event('online')); 0"); await sleep(1500)
  half = 'away'; await b.js(go('/charts')); await b.until(here + " === 'Charts'"); assert.equal(await b.js(said), '')
})
await test('a page of a server that comes in two pieces is taken over when it is whole', 'pieces', async b => {
  await b.tell('Page.navigate', { url: url + 'button' }); await b.until("!!document.getElementById('app')"); await sleep(1200)
  assert(!await b.js('window.ui_web'), 'it did not wait'); more(); await b.until('window.ui_web')
  assert.equal(await b.js('ui_web.page.dom.differs.length'), 0)
})
// One request that failed is enough for this, on a phone for example.
await test('a page of a server stays as it is until the app can show it, and what was pressed meanwhile is done then', 'away', async b => {
  const looks = "(() => { const e = document.querySelector('#app').firstElementChild, s = getComputedStyle(e); return [s.display, getComputedStyle(document.querySelector('h1')).fontSize, Math.round(document.querySelector('h1').getBoundingClientRect().x), !!document.querySelector('style[data-server]'), !!window.ui_web?.page.tree] })()"
  await b.until("window.ui_web?.page.stands"); await sleep(300)
  const before = await b.js(looks); assert.equal(before[0], 'flex'); assert.deepEqual(before.slice(3), [true, false])
  // What says that there is no connection lies over the end of the page.
  await b.until(told + ".includes('no connection')")
  const slider = "[...document.querySelectorAll('#app button')].find(e => e.textContent === 'Slider')"
  await b.js(slider + ".scrollIntoView({ block: 'center' })"); await b.press(slider); await sleep(100)
  assert.equal(await b.js(here), 'Week calendar')
  half = 'there'; await b.js("dispatchEvent(new Event('online')); 0")
  await b.until(here + " === 'Slider'"); assert.equal(await b.js("!!document.querySelector('style[data-server]')"), false)
  assert.equal(await b.js('ui_web.page.dom.differs.length'), 0); assert.equal(await b.js(said), '')
}, 'week-calendar', true)
await test('what a server wrote keeps its styles until all of ours are there', 'there', async b => {
  kit = 'away'; await b.reload(); await b.until('window.ui_web?.page.tree')
  const looks = "[...document.querySelectorAll('#app *')].map(e => { const s = getComputedStyle(e); return [s.color, s.padding, s.display, s.borderRadius, s.backgroundColor, s.font].join() }).join('\\n')", server = "!!document.querySelector('style[data-server]')"
  await sleep(500); assert.equal(await b.js('ui_web.style.whole'), false, 'nothing is missing: this tests nothing')
  assert.equal(await b.js(server), true); assert.equal(await b.js("document.querySelectorAll('#app .lacks').length"), 0); const before = await b.js(looks)
  kit = 'there'; await b.js("dispatchEvent(new Event('online')); 0"); await b.until('!' + server); assert.equal(await b.js('ui_web.style.whole'), true)
  assert.equal(await b.js(looks) === before, true)
}, 'button', true)
await test('one of another build is refused, once it is needed', 'other', async b => { await sleep(1000); assert.equal(await b.js(said), ''); await b.js(go('/charts')); await b.until(told + ".includes('There is a new version')"); assert.equal(await b.js(said), '') })
server.close()
process.exit(bad ? 1 : 0)