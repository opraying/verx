// The gallery without its `web_kit`: that is late, never comes, or is another one than the app was built with. `hosts/web/ui/src/beforehand.ts`, `dresser.ts`.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { helpers, open, sleep } from './browser.mjs'

const [, , folder, scratch] = process.argv, TYPES = { js: 'text/javascript', wasm: 'application/wasm', html: 'text/html', json: 'application/json' }
let kit = 'there', held = [], rest = false, shown = '', change = (_, data) => data
const server = createServer((q, a) => {
  const n = q.url.split('?')[0].split('/').pop(), name = n.includes('.') ? n : (n || 'index') + '.html', file = [folder + '/' + name, folder + '/assets/' + name].find(existsSync)
  const give = () => { const data = file && change(name, readFileSync(file)); a.writeHead(data ? 200 : 404, { 'Content-Type': TYPES[name.split('.').pop()] ?? 'application/octet-stream', 'Cache-Control': name.endsWith('.html') ? 'no-cache' : 'no-store' }); a.end(data ?? '') }
  // That of the page has to come, and is the one the head asks for.
  if (rest && kit !== 'there' && /^app\.\d+\.wasm$/.test(name) && name !== own(shown)) return kit === 'away' ? q.socket.destroy() : held.push([name, give])
  if (name !== 'web_kit.wasm' || kit === 'there') return give()
  if (kit === 'away') return q.socket.destroy()
  held.push([name, give])
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
/** The part of the app that is for an address. */
const own = at => 'app.' + JSON.parse(readFileSync(folder + '/parts.json', 'utf8'))['app.wasm'].findIndex(p => p.pages.includes('/' + at)) + '.wasm'
const url = `http://localhost:${server.address().port}/`, goes = () => { kit = 'there'; for (const [, give] of held.splice(0)) give() }
let bad = 0
async function test(name, how, f, changes = (_, data) => data, at = 'menu', size = {}, divided = false) {
  rest = divided; shown = at
  kit = how; held = []; change = changes
  const b = await open(url + at, scratch, size)
  try { await b.until('window.ui_web?.page.tree', 'the page'); await f(b, helpers(b)); console.log('ok   ' + name) } catch (e) { bad++; console.log(`BAD  ${name}\n     ${e.message}`); await b.shot(`${scratch}/beforehand-${bad}.png`).catch(() => {}) } finally { await b.close() }
}
/** With another text, which is as long, in what `web_kit` said beforehand. */
const AT = 'blood.worn', said = (name, data, other) => { if (!/^app(\.\d+)?\.wasm$/.test(name) || !data.includes(AT)) return data; const all = data.toString('latin1'), i = all.indexOf(AT); return Buffer.from(all.slice(0, i) + other(all.slice(i)), 'latin1') }
const LACKS = "document.querySelectorAll('#app .lacks').length", OPEN = "!!document.querySelector('[role=dialog]')", HAS = 'ui_web.style.size > 0 && ui_web.style.whole'
/** How all of it looks. */
const LOOKS = "[...document.querySelectorAll('#app, #app *')].map(e => { const s = getComputedStyle(e); return [s.color, s.padding, s.display, s.borderRadius, s.backgroundColor, s.font].join() }).join('\\n')"

await test('a page goes before web_kit is there, and looks the same after it', 'held', async b => {
  assert.equal(await b.js('ui_web.style.size'), 0, 'it waited for it: this tests nothing'); assert.equal(await b.js('ui_web.style.whole'), true); assert.equal(await b.js(LACKS), 0)
  assert.equal(await b.js('ui_web.page.dom.differs.length'), 0); const before = await b.js(LOOKS)
  goes(); await b.until(HAS); await sleep(300)
  assert.equal(await b.js(LOOKS) === before, true); assert.deepEqual(b.logs, [])
})
await test('what says that it opens something needs neither web_kit nor what no page ran', 'held', async (b, { button, key }) => {
  await b.js(button('Note') + '.focus()'); await key('Enter', 13, '\r'); await b.until("!!document.querySelector('[role=menu]')")
  await key('ArrowDown', 40); await key('ArrowDown', 40); await sleep(100)
  assert.equal(await b.js(LACKS), 0); assert.equal(await b.js('ui_web.style.size'), 0, 'web_kit is there: this tests nothing'); assert.equal(await b.js('ui_web.page.whole'), false, 'all of the app is there: this tests nothing')
  assert.match(await b.js("[...document.querySelectorAll('[role=menuitem]')].find(e => e.style.anchorName)?.textContent") ?? 'none', /^Duplicate/)
  assert.deepEqual(b.logs, [])
}, undefined, 'menu', {}, true)
// As if nobody could tell that it opens something: what was said of the looks of a dialog is not found.
const RENAME = { at: 'sheet', button: 'Rename…' }, UNKNOWN = (name, data) => said(name, data, all => all.replaceAll('@dialog.', '@d_alog.'))
await test('a button that says it opens a dialog needs neither as well', 'held', async b => {
  await b.press("[...document.querySelectorAll('#app button[aria-haspopup=dialog]')].find(e => e.textContent === 'Rename…')"); await b.until(OPEN)
  assert.equal(await b.js(LACKS), 0); assert.equal(await b.js('ui_web.style.size'), 0, 'web_kit is there: this tests nothing'); assert.deepEqual(b.logs, [])
}, undefined, RENAME.at, {}, true)
await test('what opens before web_kit is there is never seen without its looks, and what is typed meanwhile is in its field', 'held', async (b, { button, key, during }) => {
  await b.js(button(RENAME.button) + '.focus()')
  const seen = await during(`[${OPEN}, ${LACKS}]`, async () => {
    await key('Enter', 13, '\r'); await sleep(200); assert.equal(await b.js('ui_web.page.stands'), true, 'nothing was missing: this tests nothing')
    for (const c of 'Sea') await key(c, c.toUpperCase().charCodeAt(0), c)
    await sleep(300); goes(); await b.until("document.activeElement?.value === 'Sea'", 'what was typed')
  })
  assert(seen.every(([, lacks]) => lacks === 0), 'something without rules was seen'); assert.equal(seen[0][0], false); assert.equal(seen.at(-1)[0], true); assert.deepEqual(b.logs, [])
}, UNKNOWN, RENAME.at)
let dressed = null
/** At this width it is in the document from the beginning, in the drawer: what had to be opened first would have brought web_kit already. */
const SKIN = "[...document.querySelectorAll('[aria-label=Look] button')].find(e => e.textContent === 'Shadcn')"
for (const how of ['there', 'held']) await test(`themes that are changed while web_kit is ${how} are seen with all they have`, how, async (b, { during }) => {
  if (how === 'there') { await b.until(HAS); await sleep(300) }
  const before = await b.js(LOOKS), seen = await during(`[ui_web.page.stands, ${LACKS}]`, async () => { await b.js(SKIN + '.click()'); await sleep(300); if (how === 'held') { assert.equal(await b.js('ui_web.page.stands'), true, 'it did not wait: this tests nothing'); assert.equal(await b.js(LOOKS) === before, true, 'it changed already') } goes() })
  assert(seen.every(([, lacks]) => lacks === 0), 'something without rules was seen'); await b.until(HAS + ' && !ui_web.page.stands'); await sleep(3500)
  const now = await b.js(LOOKS); assert(now !== before, 'nothing changed')
  // It was written for a wide window, and this one is narrow.
  assert.deepEqual(b.logs.filter(l => !l.startsWith('the server wrote ')), [])
  if (how === 'there') dressed = now; else assert.equal(now === dressed, true, 'it is not as it would be')
}, undefined, 'menu', { width: 390, touch: true })
for (const how of ['held', 'away']) await test(`what opens is there all the same if web_kit is ${how}, and gets its looks later`, how, async (b, { button }) => {
  const began = Date.now()
  await b.press(button(RENAME.button)); await b.until(OPEN); const ms = Date.now() - began
  assert(ms < 4000, `it took ${ms} ms`); assert(await b.js(LACKS) > 0, 'nothing was missing: this tests nothing')
  goes(); await b.js("dispatchEvent(new Event('online')); 0"); await b.until(HAS); await b.until(LACKS + ' === 0')
  assert.equal(await b.js(OPEN), true)
}, UNKNOWN, RENAME.at)
await test('with another web_kit nothing counts that the one before said', 'there', async b => { assert(await b.js('ui_web.style.size') > 0); assert.deepEqual(b.logs, []) },
  (name, data) => name === 'menu.html' ? Buffer.from(data.toString().replace(/(web_kit\.wasm&quot;:&quot;)[0-9a-f]{16}/, '$1' + '0'.repeat(16))) : data)
await test('what was said beforehand and is not so any more is put right once web_kit says it', 'there', async b => {
  await b.until(HAS); await sleep(300); const now = await b.js(LOOKS)
  assert(b.logs.some(l => l.includes('build them together')), 'nobody noticed'); change = (_, data) => data
  await b.reload(); await b.until('window.ui_web?.page.tree && ' + HAS); await sleep(300); assert.equal(await b.js(LOOKS) === now, true)
}, (name, data) => said(name, data, all => all.replaceAll('display: flex', 'display: grid').replaceAll('display:flex', 'display:grid')))
// What comes by itself needs code as well, and a page that lacks that stands still until there is a connection: split.mjs, `COMES`.
const net = (b, offline) => b.tell('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }), SAYS = "(document.querySelector('#told')?.textContent ?? '')"
const opens = async b => { assert.equal(await b.js('ui_web.page.whole'), false, 'all of the app is there: this tests nothing'); await b.press("[...document.querySelectorAll('#app button[aria-haspopup=dialog]')].find(e => e.textContent === 'Rename…')"); await b.until(OPEN, 'the dialog'); assert.equal(await b.js('ui_web.page.stands'), false); assert.equal(await b.js(LACKS), 0) }
const shuts = async (b, key) => { await key('Escape', 27); await b.until('!' + OPEN, 'the end of the dialog') }
await test('without a connection before the rest of the app came the page goes on, says so where it needs more, and goes there once there is one', 'away', async (b, { key }) => {
  await net(b, true); await b.until('!navigator.onLine'); await sleep(300); await opens(b); await shuts(b, key); assert.equal(await b.js(SAYS), '')
  await b.js("setTimeout(() => ui_web.page.history.open('/charts')); 0"); await b.until(SAYS + ".includes('no connection')", 'what it says')
  goes(); await net(b, false); await b.until("document.querySelector('h1')?.textContent === 'Charts' && !ui_web.page.stands", 'the page it was to go to'); await b.until(SAYS + " === ''")
}, undefined, RENAME.at, {}, true)
await test('whoever looks at another tab and comes back, with no connection meanwhile, goes on', 'away', async (b, { key }) => {
  const hidden = on => b.js(`${on ? "Object.defineProperty(document, 'hidden', { value: true, configurable: true })" : 'delete document.hidden'}; document.dispatchEvent(new Event('visibilitychange')); 0`)
  await hidden(true); await net(b, true); await b.until('!navigator.onLine'); await sleep(300); await hidden(false); await sleep(300); await opens(b); await shuts(b, key); assert.equal(await b.js(SAYS), '')
}, undefined, RENAME.at, {}, true)
await test('a page that the browser kept, to which somebody goes back without a connection, goes on', 'away', async b => {
  await b.js("window['was here'] = true; addEventListener('pageshow', e => { window.kept = e.persisted }); 0")
  await b.tell('Page.navigate', { url: url + 'parts.json' }); await b.until("location.pathname === '/parts.json'"); await net(b, true)
  await b.js('setTimeout(() => history.back()); 0'); await b.until("window.ui_web && window['was here'] && window.kept", 'the page as it was kept'); await sleep(300); await opens(b)
}, undefined, RENAME.at, {}, true)
server.close()
process.exit(bad ? 1 : 0)
