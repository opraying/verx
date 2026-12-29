// Apps in the middle of somebody else's page, with `stories`: `scripts/web.py test`. Arguments: the program of its server, the folder of the app, and one for pictures.
// The page and the app are at two sites, as they are in earnest: between the server and the page something allows that.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { open, run, sleep } from './browser.mjs'

const [program, app, folder] = process.argv.slice(2)
const listen = s => new Promise(done => s.listen(0, '127.0.0.1', () => done(s.address().port)))
const free = async () => { const s = createServer(), port = await listen(s); await new Promise(done => s.close(done)); return port }
const port = await free(), server = spawn(program, [app, port], { stdio: 'ignore' })
process.on('exit', () => server.kill('SIGKILL'))
for (let i = 0; ; i++) { try { await fetch(`http://localhost:${port}/work.js`); break } catch (e) { if (i === 100) throw e; await sleep(50) } }
let asked = 0, away = /^$/, holds = /^$/, held = []
/** What is asked for and fits stays on its way until `let_go`. */
const hold = what => { holds = what }, let_go = () => { holds = /^$/; for (const go of held.splice(0)) go() }
const there = await listen(createServer((q, a) => {
  if (q.url.startsWith('/api/')) asked++
  const pass = () => q.pipe(request({ port, host: '127.0.0.1', path: q.url, method: q.method, headers: q.headers }, r => { a.writeHead(r.statusCode, { ...r.headers, 'access-control-allow-origin': '*' }); r.pipe(a) }))
  if (away.test(q.url)) return q.socket.destroy()
  if (holds.test(q.url)) held.push(pass); else pass()
}))
const page = (one = '') => `<!doctype html><title>A page</title><style>
  * { box-sizing: content-box; letter-spacing: 3px } body { font: 30px serif; color: rgb(200, 0, 0); margin: 40px } h1, button { background: rgb(0, 200, 0); padding: 30px } .vstack, #app { display: none }
  blood-app { width: 500px; height: 420px; margin: 20px 0 }</style>
<h1 id="own">Theirs</h1><input id="field"><p id="app">Also theirs</p>
<blood-app id="one" at="/story/3">${one}</blood-app><blood-app id="two" style="width: 300px"></blood-app><div id="other"></div><p style="height: 2000px">below</p>
<script>heard = []; told = []; document.addEventListener('here', e => heard.push([e.target.id, e.detail.url, e.detail.title])); document.addEventListener('said', e => told.push([e.target.id, e.detail]))
  if (location.pathname === '/written') one.data = { reader: 'Early' }</script>
<script type="module" src="http://localhost:${there}/blood_app.js"></script>`
/** As the server of the page asks for it, to put it in. */
const part = async (at, more = '') => { const got = await fetch(`http://127.0.0.1:${there}${at}`, { headers: { accept: 'application/vnd.blood.part' + more } }); return { status: got.status, type: got.headers.get('content-type'), policy: got.headers.get('content-security-policy') ?? got.headers.get('referrer-policy') ?? got.headers.get('x-content-type-options'), text: await got.text() } }
const here = await listen(createServer(async (q, a) => { const one = q.url.startsWith('/written') ? (await part('/story/3', '; width=500; height=420')).text : ''; a.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); a.end(page(one)) }))

const b = await open(`http://127.0.0.1:${here}/there?x=1`, folder)
const into = id => `document.getElementById('${id}').shadowRoot`, says = id => `(${into(id)}?.querySelector('#app')?.innerText ?? '')`
const button = (id, name) => `[...${into(id)}.querySelectorAll('button')].find(e => (e.getAttribute('aria-label') ?? e.textContent).trim() === ${JSON.stringify(name)})`
/** `press` of the others asks the page what is there, and that knows only the element of the app. */
const press = async words => { const [x, y] = await b.js(`(async () => { const e = ${words}, at = () => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }; e.scrollIntoView({ block: 'nearest' })
  // The page it is on may still be coming in.
  for (let was = '', still = 0; still < 3; ) { const now = at().join(); still = now === was ? still + 1 : 0; was = now; await new Promise(requestAnimationFrame) }
  return at() })()`); await b.mouse('mousePressed', x, y); await b.mouse('mouseReleased', x, y) }

const tests = {
  async 'two of them are there, each at a page of its own, and the page is as it was'() {
    await b.until(says('one') + ".includes('Reader 5')"); await b.until(says('two') + ".includes('Story number 8')")
    assert.deepEqual(await b.js("[location.pathname + location.search, document.title, history.length, getComputedStyle(own).backgroundColor, document.documentElement.className, document.documentElement.dir]"), ['/there?x=1', 'A page', await b.js('history.length'), 'rgb(0, 200, 0)', '', ''])
    assert(await b.js("heard.some(h => h[0] === 'one' && h[1] === '/story/3' && h[2] === 'Story number 3')"))
    // Those that the server wrote came with their answers, unless the app was there sooner.
    assert(asked <= 3)
  },
  async 'the script learns from the app what its files are called, and asks for them so'() {
    const all = await b.js("performance.getEntriesByType('resource').map(e => e.name).filter(u => /\\/(app|web_kit)\\.wasm|\\/work\\.js/.test(u))")
    assert(all.length >= 2 && all.every(u => /\?v=[0-9a-f]{16}$/.test(u)), all.join())
  },
  async 'they look as they do alone'() {
    const look = `(() => { const h = [...${into('one')}.querySelectorAll('h1')].at(-1), s = getComputedStyle(h), a = ${into('one')}.querySelector('#app'); return [s.fontFamily.startsWith('system-ui'), s.backgroundColor, s.letterSpacing, s.fontSize, s.paddingTop, s.color !== 'rgb(200, 0, 0)', a.clientWidth, a.clientHeight] })()`
    assert.deepEqual(await b.js(look), [true, 'rgba(0, 0, 0, 0)', 'normal', '24px', '0px', true, 500, 420])
    // A line needs what only the page itself can register.
    assert.equal(await b.js(`getComputedStyle(${button('one', 'Liked 0')}).borderTopStyle`), 'solid')
  },
  async 'what is done in one is done in it alone'() {
    const length = await b.js('history.length')
    await press(button('two', 'Story number 2')); await b.until(says('two') + ".includes('on story 2')")
    await press(button('two', 'Liked 0')); await b.until(says('two') + ".includes('Liked 1')")
    assert(await b.js(says('one') + ".includes('Liked 0')"))
    assert.equal(await b.js('history.length'), length)
    await b.shot(folder + '/embed.png')
    await press(button('two', 'Stories')); await b.until("heard.at(-1)[0] === 'two' && heard.at(-1)[1] === '/'")
    await b.js("one.setAttribute('at', '/story/5')"); await b.until(says('one') + ".includes('on story 5')")
  },
  async 'typing in it, and beside it'() {
    await press(`[...${into('one')}.querySelectorAll('input')].at(-1)`); await b.tell('Input.insertText', { text: 'mine' })
    assert.equal(await b.js(`${into('one')}.activeElement.value`), 'mine')
    await press('field'); await b.tell('Input.insertText', { text: 'theirs' })
    assert.equal(await b.js('field.value'), 'theirs')
  },
  async 'one that is moved goes on, and one that is taken away ends'() {
    await b.js("window.kept = one.page; other.append(one)"); await sleep(100)
    assert(await b.js("one.page === kept") && await b.js(says('one') + ".includes('on story 5')"))
    await b.js("window.was = two; window.gone = two.page; two.remove()"); await sleep(100)
    assert(await b.js("was.page === null && gone.ground.ends.aborted && !gone.poke({ is: 'Look' })"))
  },
  async 'what the page gives the app hears, and the page what the app says'() {
    await b.js("told = []; one.data = { reader: 'Nobody' }; one.data = { reader: 'Ann' }"); await b.until(says('one') + ".includes('As Ann')")
    await b.js(`one.setAttribute('data', '{"reader":"Bo"}')`); await b.until(says('one') + ".includes('As Bo')")
    // It may be anything, and the app goes on.
    await b.js('one.data = [1, null]'); await sleep(50); assert(await b.js(says('one') + ".includes('As Bo')"))
    assert.deepEqual(await b.js("['x'.repeat(2 ** 20), undefined, 1n].map(v => { try { one.data = v; return 'took it' } catch (e) { return e.name } })"), ['RangeError', 'TypeError', 'TypeError'])
    assert.deepEqual(await b.js('[one.data, told]'), [[1, null], []])
    // Below it is still the page it came from.
    await press(button('one', 'Liked 0').replace('].find(', '].findLast(')); await b.until('told.length')
    assert.deepEqual(await b.js('told'), [['one', { story: 5, liked: 1 }]])
  },
  async 'one that the server of the page put there is seen before any script, and loses nothing that was done'() {
    const { status, type, policy, text } = await part('/story/3')
    assert.deepEqual([status, type, policy], [200, 'application/vnd.blood.part; charset=utf-8', null]); assert(!/<html|ui_web\.js/.test(text))
    assert.equal((await part('/nothing/here')).status, 404)
    hold(/\.wasm|blood_app\.js/); asked = 0
    // Not waited for: the page has not ended while its script is on its way.
    void b.tell('Page.navigate', { url: `http://127.0.0.1:${here}/written` })
    await b.until("location.pathname === '/written' && " + says('one') + ".includes('Reader 5')")
    assert(!await b.js("customElements.get('blood-app')"))
    const look = `(() => { const h = [...${into('one')}.querySelectorAll('h1')].at(-1), s = getComputedStyle(h), r = h.getBoundingClientRect(), a = ${into('one')}.querySelector('#app'); return [s.fontFamily, s.backgroundColor, s.color, s.letterSpacing, s.fontSize, r.x, r.y, r.width, a.clientWidth, a.clientHeight, getComputedStyle(${button('one', 'Liked 0')}).borderTopStyle] })()`
    const before = await b.js(look); assert.equal(before.at(-1), 'solid'); assert.deepEqual(before.slice(-3, -1), [500, 420])
    await press(`[...${into('one')}.querySelectorAll('input')].at(-1)`); await b.tell('Input.insertText', { text: 'mine' })
    await press(button('one', 'Liked 0'))
    await b.shot(folder + '/embed-written.png')
    let_go(); await b.until('window.one.page?.tree')
    // It came with its answers: nothing is asked for again, and nothing was another for a moment.
    assert.deepEqual(await b.js('one.page.dom.differs'), [])
    await b.until(says('one') + ".includes('Liked 1') && " + says('one') + ".includes('As Early')")
    assert.equal(await b.js(`[...${into('one')}.querySelectorAll('input')].at(-1).value`), 'mine')
    assert.deepEqual(await b.js(look.replace('Liked 0', 'Liked 1')), before)
    assert.deepEqual(await b.js(`[one.page.dom.differs, ${into('one')}.querySelectorAll('style, script').length, told]`), [[], 0, [['one', { story: 3, liked: 1 }]]])
  },
  async 'one that the server put there stays as it is while a part of the app does not come'() {
    // Asked for in vain by the page and by its threads: what has a number is a part.
    away = /\/app\.\d+\.wasm/
    await b.tell('Page.navigate', { url: `http://127.0.0.1:${here}/written` })
    await b.until('window.one?.page?.stands'); await sleep(300)
    const look = `(() => { const s = getComputedStyle([...${into('one')}.querySelectorAll('h1')].at(-1)); return [s.fontSize, s.fontFamily, s.letterSpacing] })()`, before = await b.js(look)
    assert.equal(before[0], '24px'); assert.equal(await b.js('!!one.page.tree'), false)
    await press(button('one', 'Liked 0'))
    away = /^$/; await b.js("dispatchEvent(new Event('online')); 0")
    await b.until(says('one') + ".includes('Liked 1')"); assert.deepEqual(await b.js(look), before)
    assert.equal(await b.js(`${into('one')}.querySelectorAll('style, script').length`), 0)
    // Those that were refused on purpose.
    for (let i = b.logs.length; i--;) if (b.logs[i].includes('ERR_EMPTY_RESPONSE')) b.logs.splice(i, 1)
  },
  async 'one without that asks the server itself, and is seen before the app is there'() {
    hold(/\.wasm/); asked = 0
    void b.tell('Page.navigate', { url: `http://127.0.0.1:${here}/there` })
    await b.until("location.pathname === '/there' && " + says('one') + ".includes('Reader 5') && " + says('two') + ".includes('Story number 8')")
    assert(await b.js('one.page === null && two.page === null'))
    await press(button('two', 'Story number 2'))
    let_go(); await b.until('one.page?.tree && two.page?.tree'); await b.until(says('two') + ".includes('on story 2')")
    assert.deepEqual(await b.js('one.page.dom.differs'), [])
    assert.equal(await b.js(`${into('one')}.adoptedStyleSheets.length`), 3)
  },
}
const ground = (path, words) => { const all = readFileSync(new URL(path, import.meta.url), 'utf8'); return words.exec(all)[1] }
assert.equal(ground('../../ui/html/part.blood', /const GROUND: str = "(.*)"/), ground('../../hosts/web/ui/src/ground.ts', /const GROUND = '(.*)'/), 'an element looks the same from a server')
await run({ ...b, until: (words, what) => b.until(words === 'window.ui_web?.page.tree' ? 'window.one?.page?.tree' : words, what) }, tests, folder)
