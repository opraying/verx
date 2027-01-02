// What the web host can do and no page of the gallery shows, with `web_trial_guest`: `scripts/web.py test`. Arguments: the address, and a folder for pictures.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { helpers, near, open, run, sleep } from './browser.mjs'

const [url, folder] = process.argv.slice(2)
mkdirSync(folder, { recursive: true })
const b = await open(url, folder, { glides: true })
const { js, press, until } = b, { button, box, during, key } = helpers(b)
const named = name => `document.querySelector('#app [data-u][aria-label="${name}"]')`
const PICTURE = "(p => p && (r => [r.x, r.y, r.width])(p.getBoundingClientRect()))(document.querySelector('[data-flight]'))"
const still = "document.querySelectorAll('[data-flight],[data-flying]').length"
const steps = seen => { const all = seen.filter(Boolean); return all.slice(1).map((p, i) => Math.hypot(p[0] - all[i][0], p[1] - all[i][1])) }

// Of several, as pages lie over each other, the one that is seen.
const front = name => `[...document.querySelectorAll('#app button')].findLast(e => (e.getAttribute('aria-label') ?? e.textContent).trim() === ${JSON.stringify(name)} && e.checkVisibility({ visibilityProperty: true }))`
const field = name => `document.querySelector('#app input[aria-label="${name}"]')`
const at = async (path, title) => { await until(`location.pathname + location.search === ${JSON.stringify(path)} && document.title === ${JSON.stringify(title)}`, `${path} with ${title}`); await sleep(450) }
const load = async to => { await b.tell('Page.navigate', { url: to }); await sleep(500); await until('window.ui_web?.page.tree', to) }

const tests = {
  async 'an app that says nothing of its looks has some'() { assert.equal(await js("getComputedStyle(document.querySelector('h1')).fontWeight"), '600') },
  async 'what comes where another one was flies there from it'() {
    const seen = await during(PICTURE, () => press(button('Swap')))
    const all = seen.filter(Boolean)
    near(all[0][0], 24)
    assert(all[0][2] < 90 && all.at(-1)[2] > 155, 'it grows')
    assert(new Set(all.map(p => p[0])).size > 8, 'it is seen on its way')
    assert.equal(await js(still), 0)
  },
  async 'what turns back on its way begins where it is seen'() {
    const from = await box(named('Show wood'))
    const seen = await during(PICTURE, async () => { await press(named('Show wood')); await sleep(150); await press(named('Close wood')) })
    const all = seen.filter(Boolean), far = Math.max(...all.map(p => p[0]))
    assert(far > from.x + 40, `it went as far as ${far}`)
    assert(Math.max(...steps(seen)) < (far - from.x) * 0.7, `it jumps by ${Math.max(...steps(seen))}`)
    assert(Math.abs(all.at(-1)[0] - from.x) < 4, `it ends at ${all.at(-1)[0]}`)
    assert.equal(await js(still), 0)
  },
  async 'the files of the app are asked for by what is in them, so that a browser may keep them'() {
    const all = await js(`Promise.all([...new Set(performance.getEntriesByType('resource').map(e => e.name))].filter(u => /\\.(wasm|js)(\\?|$)/.test(u) && u.startsWith(location.origin)).map(async u => {
      const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(u)).arrayBuffer()))
      return [new URL(u).pathname, [...sum].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16)] }))`)
    assert.ok(['app.wasm', 'web_kit.wasm', 'ui_web.js', 'work.js'].every(n => all.some(([u]) => u.endsWith('/' + n))), JSON.stringify(all))
    // In a folder of its own, for this is a site of plain files: another mark is no file, and not the one there is.
    for (const [u, sum] of all) assert.equal(u.split('/').slice(1, 3).join('/'), 'f/' + sum, u)
    assert.equal((await fetch(new URL('/f/0123456789abcdef/app.wasm', process.argv[2]))).status, 404)
  },
  async 'each page has an address, and the browser goes back and forward through them'() {
    await press(front('Notes')); await at('/notes', 'Notes')
    await press(front('Counted 0')); await until(button('Counted 1'))
    await press(front('Open 1')); await at('/notes/1', 'Note 1')
    assert.equal(await js('history.length'), entries + 2)
    await js('history.back()'); await at('/notes', 'Notes')
    // It is the page it was, not another one like it.
    assert(await js(`!!${button('Counted 1')}`))
    await js('history.forward()'); await at('/notes/1', 'Note 1')
    await js('history.go(-2)'); await at('/', 'Trials')
    await js('history.go(2)'); await at('/notes/1', 'Note 1')
  },
  async 'the way back in the app is that of the browser'() {
    const before = await js('history.length')
    await press(front('Notes')); await at('/notes', 'Notes')
    assert.equal(await js('history.length'), before)
    await js('history.forward()'); await at('/notes/1', 'Note 1')
    await js('history.back()'); await at('/notes', 'Notes')
  },
  async 'a link leads to its page without loading everything again'() {
    await js('window.still = true')
    await press("[...document.querySelectorAll('[data-link]')].find(e => e.textContent === 'the second note')"); await at('/notes/2', 'Note 2')
    assert(await js('window.still'))
  },
  async 'a page that is not to be left is asked about, and the address stays with it'() {
    await press(field('Draft')); await b.tell('Input.insertText', { text: 'words' }); await sleep(100)
    await js('history.back()'); await until(button('Keep writing'))
    await sleep(300); assert.equal(await js('location.pathname'), '/notes/2')
    await press(front('Keep writing')); await sleep(400); await at('/notes/2', 'Note 2')
    const before = await js('history.length')
    await js('history.back()'); await until(button('Throw away')); await sleep(300)
    await press(front('Throw away')); await at('/notes', 'Notes')
    assert.equal(await js('history.length'), before)
    await js('history.forward()'); await at('/notes/2', 'Note 2')
  },
  async 'what is looked for is in the address, and is not a place to go back to'() {
    await js('history.go(-2)'); await at('/', 'Trials')
    await press(front('Find')); await at('/find', 'Find')
    const before = await js('history.length')
    await press(field('Words')); await b.tell('Input.insertText', { text: 'a b' }); await at('/find?text=a%20b', 'Find')
    assert.equal(await js('history.length'), before)
    await js('history.back()'); await at('/', 'Trials')
    await js('history.forward()'); await at('/find?text=a%20b', 'Find')
    assert.equal(await js(field('Words') + '.value'), 'a b')
  },
  async 'a field of one line tells its caret and what is selected, and suggestions lie beside their letter'() {
    await load(url + 'find'); await at('/find', 'Find')
    const words = field('Words'), said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent"
    await press(words); await b.tell('Input.insertText', { text: 'né ok' }); await until(words + ".value === 'né ok'"); await sleep(100)
    // In bytes, as the app counts.
    await js(words + '.setSelectionRange(1, 4)'); await until(said + ".endsWith('1 to 5.')")
    const list = () => js(`(() => { const e = ${words}, l = document.getElementById(e.getAttribute('aria-controls')); return l && l.role === 'listbox' ? l.getBoundingClientRect().x - e.getBoundingClientRect().x : null })()`)
    await js(words + '.select()'); await b.tell('Input.insertText', { text: '@' }); await sleep(300)
    const first = await list(); assert(first !== null, 'no list')
    await js(words + '.select()'); await b.tell('Input.insertText', { text: 'a long way @a' }); await sleep(300)
    const later = await list(); assert(later !== null && later - first > 50, `${first} ${later}`)
    await key('Enter', 13, '\r'); await until(words + ".value === 'a long way @ann '")
  },
  async 'an address opens its page, with the way back there, and loading again stays'() {
    await load(url + 'notes/3'); await at('/notes/3', 'Note 3')
    await press(front('Notes')); await at('/notes', 'Notes')
    await b.reload(); await at('/notes', 'Notes')
  },
  async 'an address without a page says so and stays, and a place nobody can read leads to its page all the same'() {
    await load(url + 'nowhere'); await at('/nowhere', 'Page not found')
    await b.reload(); await at('/nowhere', 'Page not found')
    await press(button('Go to the start')); await at('/', 'Trials')
    await js("history.replaceState({ blood: { url: '/notes/2', resume: '{old', at: 5, before: null } }, '', '/notes/2')")
    await b.reload(); await at('/notes/2', 'Note 2')
  },
  async 'an address shows its page where it stays, and nothing slides in'() {
    const { identifier } = await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: `window.places = []; const look = () => { const e = document.querySelector('#app input[aria-label="Draft"]'); if (e) places.push(e.getBoundingClientRect().x); if (places.length < 30) requestAnimationFrame(look) }; requestAnimationFrame(look)` })
    await load(url + 'notes/2'); await until('places.length === 30')
    await b.tell('Page.removeScriptToEvaluateOnNewDocument', { identifier })
    assert.deepEqual(await js('[...new Set(places)]'), [24])
  },
  // Chrome does that about once in some thousand times, and says nothing.
  async 'an app begins where the browser never says that something is compiled, and tells what it waits for'() {
    const opens = async (source, until) => {
      const { identifier } = await b.tell('Page.addScriptToEvaluateOnNewDocument', { source })
      try { await b.tell('Page.navigate', { url: url + 'notes/2' }); await until() } finally { await b.tell('Page.removeScriptToEvaluateOnNewDocument', { identifier }) }
    }
    await opens('window.asked = 0; WebAssembly.compileStreaming = () => { asked++; return new Promise(() => {}) }', () => at('/notes/2', 'Note 2'))
    assert(await js('asked') > 0, 'nothing was asked: this tests nothing'); assert.deepEqual(await js('[...ui_waits]'), [])
    await opens('WebAssembly.instantiate = () => new Promise(() => {})', () => until("window.ui_waits?.has('the guests')"))
    assert.deepEqual(await js('[...ui_waits]'), ['the guests'])
    await load(url + 'notes/2'); await at('/notes/2', 'Note 2')
  },
  async 'an app that is not divided has web_kit compiled beside it, and not after it'() {
    const { identifier } = await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: "window.compiled = false; const { compile, compileStreaming } = WebAssembly; WebAssembly.compile = (...a) => compile.apply(WebAssembly, a).finally(() => { compiled = true }); WebAssembly.compileStreaming = got => { if (!got.url.includes('web_kit')) return new Promise(() => {}); window.beside = !compiled; return compileStreaming.call(WebAssembly, got) }" })
    try { await b.tell('Page.navigate', { url: url + 'notes/2' }); await until("'beside' in window") } finally { await b.tell('Page.removeScriptToEvaluateOnNewDocument', { identifier }) }
    assert(await js('beside')); await load(url + 'notes/2'); await at('/notes/2', 'Note 2')
  },
  async 'who would lose something is asked before the page goes'() {
    const asked = "(e => { dispatchEvent(e); return e.defaultPrevented })(new Event('beforeunload', { cancelable: true }))"
    assert.equal(await js(asked), false)
    await press(field('Draft')); await b.tell('Input.insertText', { text: 'x' }); await sleep(100)
    assert.equal(await js(asked), true)
    await key('Backspace', 8); await sleep(100)
    assert.equal(await js(asked), false)
  },
  async 'a drawing has pixels, a round gradient, and becomes a picture'() {
    await load(url + 'drawn'); await at('/drawn', 'Drawn')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent"
    await press(front('Measure')); await until(said + " === 'measured.'")
    await press(front('Render')); await until(said + '.length > 20')
    const seen = (await js(said)).slice('measured.'.length).match(/\d+/g).map(Number)
    const want = [[128, 0, 0, 128], [0, 0, 0, 0], [0, 128, 0, 128], [0, 0, 255, 255], [255, 0, 0, 255], [0, 0, 255, 255], [128, 0, 128, 255]].flat()
    assert(seen.length === want.length && seen.every((n, i) => Math.abs(n - want[i]) < 12), `${seen}`)
    // On the page it is the same.
    await b.shot(folder + '/drawn.png')
  },
  async 'a picture of the app is as large as it says before it is there, and the browser takes the file for the screen'() {
    const it = name => `document.querySelector('#app [aria-label="${name}"], #app [alt="${name}"]')`, said = it('Heard') + '.textContent'
    // Held back until it was measured without them.
    await b.tell('Network.enable'); await b.tell('Network.setBlockedURLs', { urls: ['*/assets/*.png'] })
    await load(url + 'pictures'); await at('/pictures', 'Pictures')
    const sizes = async () => Object.fromEntries(await Promise.all(['plain', 'wide', 'high', 'named'].map(async n => { const r = await box(it(n)); return [n, [r.width, r.height]] })))
    const want = { plain: [24, 12], wide: [60, 30], high: [80, 40], named: [16, 16] }
    assert.deepEqual(await sizes(), want)
    const wide = async () => { const r = await box(it('stretched') + '.matches("img") ? ' + it('stretched') + ' : ' + it('stretched') + '.querySelector("img")'); return [r.width, r.height] }
    assert.deepEqual(await wide(), [200, 100])
    await until(said + ".includes('plain failed')", 'what cannot be loaded is told')
    await b.tell('Network.setBlockedURLs', { urls: [] })
    b.logs.splice(0, Infinity, ...b.logs.filter(l => !/ERR_BLOCKED_BY_CLIENT/.test(l)))
    for (const [scale, file] of [[2, 'logo%402x.png'], [1, 'logo.png'], [3, 'logo%403x.png']]) {
      await b.tell('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: scale, mobile: false })
      await load(url + 'pictures'); await at('/pictures', 'Pictures')
      await until(said + ".includes('plain 24 12') && " + said + ".includes('named 16 16') && " + said + ".includes('none failed')", 'each is told once it is there')
      const [name, mark] = (await js(`${it('plain')}.currentSrc.split('/').at(-1)`)).split('?')
      assert.equal(name, file); assert.match(mark, /^v=[0-9a-f]{16}$/)
      assert.deepEqual(await sizes(), want); assert.deepEqual(await wide(), [200, 100])
    }
    assert.equal(await js(`${it('none')}.hasAttribute('src')`), false)
    await b.tell('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 2, mobile: false })
  },
  async 'a font that came with the app is worn in the weight that is asked for, and is loaded once'() {
    const size = name => box(`document.querySelector('#app [aria-label="${name}"]')`), wide = async name => Math.round((await size(name)).width)
    // What is there before the font has its room: this one is more than four times as wide as others.
    await b.tell('Network.enable'); await b.tell('Network.setBlockedURLs', { urls: ['*/assets/*.ttf*'] })
    await load(url + 'pictures'); await at('/pictures', 'Pictures')
    const before = await size('own line')
    await b.tell('Network.setBlockedURLs', { urls: [] })
    b.logs.splice(0, Infinity, ...b.logs.filter(l => !/ERR_BLOCKED_BY_CLIENT/.test(l)))
    await load(url + 'pictures'); await at('/pictures', 'Pictures')
    await until("[...document.fonts].filter(f => /^\"?Wide Test\"?$/.test(f.family) && f.status === 'loaded').length === 2", 'both files are loaded')
    const after = await size('own line')
    assert.equal(Math.round(after.width), 620)
    assert.ok(Math.abs(before.width / after.width - 1) < .06 && Math.abs(before.height - after.height) <= 1, `${before.width} x ${before.height}, then ${after.width} x ${after.height}`)
    assert.deepEqual([await wide('own font'), await wide('own bold')], [80, 120])
    assert.ok(await wide('usual') < 60)
    const got = await js("performance.getEntriesByType('resource').map(e => e.name).filter(n => /ttf/.test(n)).map(n => n.split('/assets/')[1]).sort()")
    assert.equal(got.length, 2, got.join(' ')); assert.match(got[0], /^fonts\/WideTest-Bold\.ttf\?v=[0-9a-f]{16}$/)
  },
  async 'a word of an input method is told when it is there, and the caret stays where the app cuts'() {
    await load(url + 'given'); await at('/given', 'Given')
    const draft = field('Draft'), caret = `${draft}.selectionStart`
    await press(draft); await b.tell('Input.insertText', { text: 'one two' }); await sleep(100)
    await js(`${draft}.setSelectionRange(3, 3)`)
    await b.tell('Input.insertText', { text: 'x' }); await sleep(100)
    assert.deepEqual([await js(draft + '.value'), await js(caret)], ['one two', 3])
    await b.tell('Input.imeSetComposition', { text: 'nix', selectionStart: 3, selectionEnd: 3 }); await sleep(150)
    assert.equal(await js(draft + '.value'), 'onenix two', 'nobody cuts what is being composed')
    await b.tell('Input.insertText', { text: '你' }); await sleep(150)
    assert.deepEqual([await js(draft + '.value'), await js(caret)], ['one你 two', 4])
  },
  async 'a button opens the menu of the platform, by the pointer and by keys'() {
    await load(url + 'given'); await at('/given', 'Given')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent", open = "document.querySelectorAll('.platform-menu').length"
    const row = name => `[...document.querySelectorAll('.platform-menu [role^=menuitem]')].find(e => e.querySelector('.says').textContent === '${name}')`
    await press(button('Actions')); await until(open + ' === 1')
    assert.equal(await js(row('Copy') + '.ariaChecked'), 'true')
    await b.shot(folder + '/menu.png')
    // What is off does nothing; a press beside it closes it, and does nothing else.
    await press(row('Paste')); assert.equal(await js(open), 1)
    await press(button('Actions')); await sleep(200); assert.equal(await js(open), 0)
    await press(button('Actions')); await until(open + ' === 1')
    await press(row('Copy')); await until(said + " === 'copy.'"); assert.equal(await js(open), 0)
    await js(button('Actions') + '.focus()')
    await key('Enter', 13, '\r'); await until(open + ' === 1')
    await key('ArrowUp', 38); await key('ArrowUp', 38); await key('ArrowRight', 39); await until(open + ' === 2')
    await key('ArrowDown', 40); await key('Enter', 13); await until(said + " === 'copy.bob.'")
    assert.equal(await js(open), 0); assert(await js(`document.activeElement === ${button('Actions')}`), 'the focus is back')
    await key('Enter', 13, '\r'); await until(open + ' === 1'); await key('Escape', 27); assert.equal(await js(open), 0)
  },
  async 'the right button opens the menu of what is there, and a field keeps that of the browser'() {
    await load(url + 'given'); await at('/given', 'Given')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent", open = "document.querySelectorAll('.platform-menu').length"
    const right = async e => { const r = await box(e); await b.mouse('mousePressed', r.x + 20, r.y + 20, { button: 'right', buttons: 2 }); await b.mouse('mouseReleased', r.x + 20, r.y + 20, { button: 'right' }); await sleep(150); return r }
    const r = await right(named('Place')); assert.equal(await js(open), 1)
    const m = await box("document.querySelector('.platform-menu')"); near(m.x, r.x + 20); near(m.y, r.y + 20)
    await press("document.querySelectorAll('.platform-menu [role=menuitem]')[1]"); await until(said + ".endsWith('close.')")
    const kept = "(e => { const c = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true }); e.dispatchEvent(c); return c.defaultPrevented })"
    assert.equal(await js(kept + `(${field('Draft')})`), false)
  },
  async 'a file that is let go on a place for it can be read, and beside it the page stays'() {
    await load(url + 'given'); await at('/given', 'Given')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent"
    const drag = (kind, on) => js(`(e => { const d = new DataTransfer(); d.items.add(new File(['in the file'], 'a b.txt')); const r = e.getBoundingClientRect(), x = new DragEvent('${kind}', { bubbles: true, cancelable: true, composed: true, dataTransfer: d, clientX: r.x + 5, clientY: r.y + 5 }); e.dispatchEvent(x); return x.defaultPrevented })(${on})`)
    assert(await drag('dragover', named('Place'))); await until(said + ".endsWith('over.')")
    assert(await drag('dragover', field('Draft'))); await until(said + ".endsWith('over.left.')")
    assert(await drag('drop', field('Draft'))); await sleep(150); assert(await js(said + ".endsWith('over.left.')"))
    await drag('dragover', named('Place')); await drag('drop', named('Place')); await until(said + ".endsWith('over.left.over.left.in the file.')")
  },
  // The clipboard and the panels are made up here: the real ones are those of whoever runs this.
  async 'the clipboard is read once the browser gives it, and the page stands still until then'() {
    await load(url + 'shared'); await at('/shared', 'Shared')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent"
    await js(`{ let has = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async all => { await new Promise(d => setTimeout(d, 50)); has = all }, read: () => new Promise((d, no) => { window.agrees = () => d(has); window.refuses = () => no(new DOMException('no', 'NotAllowedError')) }) } }) } 0`)
    await js('window.open = (...a) => { (window.opened ??= []).push(a[0]); return null }; 0')
    await press(button('Copy')); await until(said + " === 'copied.'")
    await press(button('Paste')); await sleep(200); assert.equal(await js(said), 'copied.')
    // What is pressed meanwhile comes after it.
    await press(button('Kinds')); await sleep(100); assert.equal(await js(said), 'copied.')
    await js('agrees()'); await until(said + " === 'copied.words <b>words</b> 0.[Kind.Text, Kind.Html].'")
    await press(button('Paste')); await sleep(100); await js('refuses()'); await until(said + ".endsWith('.no text no html 0.')")
    // Nobody pressed anything: nothing is read, and the app goes on.
    await js("window.was = navigator.userActivation; Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false, hasBeenActive: true } })")
    const warned = b.logs.length
    await press(button('Paste')); await until(said + ".endsWith('.no text no html 0.no text no html 0.')")
    assert.equal(b.logs.splice(warned).length, 1)
    // And no address is opened, but when somebody did.
    await press(button('Visit')); await until(said + ".endsWith('.stayed.')"); assert.equal(await js('window.opened?.length ?? 0'), 0)
    assert.equal(b.logs.splice(warned).length, 1)
    await js("Object.defineProperty(navigator, 'userActivation', { configurable: true, value: window.was }); 0")
    await press(button('Visit')); await until(said + ".endsWith('.left.')"); assert.deepEqual(await js('window.opened'), ['https://example.org/'])
  },
  async 'files that are chosen are read by the page and by work, a folder is listed, and one is saved'() {
    await load(url + 'shared'); await at('/shared', 'Shared')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent"
    const gives = files => js(`HTMLInputElement.prototype.click = function () { window.asked = [this.multiple, this.webkitdirectory, this.accept]; const files = ${files}; if (!files) return void setTimeout(() => this.dispatchEvent(new Event('cancel'))); const d = new DataTransfer(); for (const [path, text] of files) d.items.add(new File([text], path.split('/').at(-1))); this.files = d.files; [...this.files].forEach((f, i) => Object.defineProperty(f, 'webkitRelativePath', { value: files[i][0] })); Object.defineProperty(this, 'files', { value: this.files }); setTimeout(() => this.dispatchEvent(new Event('change'))) }; 0`)
    const has = async (...all) => { for (const one of all) await until(`${said}.includes(${JSON.stringify(one)})`, one) }
    await gives("[['a b.txt', 'Grüße']]"); await press(button('Open')); await has('a b.txt.', 'first Gr', 'read Grüße.')
    assert.deepEqual(await js('asked'), [false, false, '.txt'])
    await gives("[['c.txt', 'three'], ['empty.txt', '']]"); await press(button('Open some')); await has('c.txt.empty.txt.', 'first thr.', 'first .', 'read three.', 'read .')
    await gives("[['Docs/b.txt', 'bb'], ['Docs/Old/x.txt', 'x'], ['Docs/A.txt', 'a']]"); await press(button('Open a folder')); await has('Docs.', 'A.txt:1 b.txt:2 Old/.')
    await gives('null'); await press(button('Open')); await has('It was left without an answer.')
    await js("window.showSaveFilePicker = async o => ({ name: o.suggestedName, createWritable: async () => ({ write: async b => { window.wrote = await b.text() }, close: async () => {} }) })")
    await press(button('Save')); await has('salt.txt.', 'read salted.'); assert.equal(await js('wrote'), 'salted')
  },
  async 'photos come without what is written beside them, upright, and no larger than the app wants them'() {
    await load(url + 'shared'); await at('/shared', 'Shared')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent"
    // A JPEG of 60 by 40 that lies on its side, with a place, a comment and a film behind it; a PNG with a text; and one that is none.
    await js(`(async () => {
      const on = new OffscreenCanvas(60, 40), pen = on.getContext('2d'); pen.fillStyle = '#e11d48'; pen.fillRect(0, 0, 60, 40)
      const bytes = async type => new Uint8Array(await (await on.convertToBlob({ type })).arrayBuffer()), words = s => [...s].map(c => c.charCodeAt(0))
      const part = (kind, all) => [0xff, kind, all.length + 2 >> 8, all.length + 2 & 255, ...all], j = await bytes('image/jpeg'), p = await bytes('image/png')
      const exif = [...words('Exif'), 0, 0, ...words('II'), 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0, ...words('SECRET place')]
      const shot = [0xff, 0xd8, ...part(0xe1, exif), ...part(0xfe, words('SECRET words')), ...j.subarray(2), ...words('SECRET film')]
      const text = [0, 0, 0, 12, ...words('tEXtSECRET place'), 0, 0, 0, 0], drawn = [...p.subarray(0, 33), ...text, ...p.subarray(33)]
      window.shots = [new File([new Uint8Array(shot)], 'IMG 1.JPEG'), new File([new Uint8Array(drawn)], 'b.png'), new File(['none'], 'c.heic')]
      window.picks = (...which) => { HTMLInputElement.prototype.click = function () { window.asked = [this.multiple, this.accept, this.getAttribute('capture')]; const d = new DataTransfer(); for (const i of which) d.items.add(shots[i]); Object.defineProperty(this, 'files', { value: d.files }); setTimeout(() => this.dispatchEvent(new Event(which.length ? 'change' : 'cancel'))) } }
      window.seen = async () => Promise.all(${said}.split(/ missed [0-9]+\./).at(-2).split('blob:').slice(1).map(async a => { const b = await (await fetch('blob:' + a.split('#')[0])).blob(), m = await createImageBitmap(b, { imageOrientation: 'from-image' }); return [b.type, m.width, m.height, (await b.text()).includes('SECRET')].join() }))
    })()`)
    await js('picks(0, 1, 2)'); await press(button('Photos')); await until(said + ".endsWith(' missed 0.')")
    assert.deepEqual(await js('asked'), [true, 'image/*', null])
    assert(/^IMG 1\.jpg blob:\S+ 1\.jpg b\.png blob:\S+\/b\.png missed 0\.$/.test(await js(said)), await js(said))
    assert.deepEqual(await js('seen()'), ['image/jpeg,40,60,false', 'image/png,60,40,false'])
    await js('picks(0, 2, 1)'); await press(button('Small photos')); await until(said + ".endsWith(' missed 1.')")
    assert.deepEqual(await js('seen()'), ['image/jpeg,13,20,false', 'image/png,20,13,false'])
    await js('picks()'); await press(button('Photos')); await until(said + ".endsWith('It was left without an answer.')")
    // A computer opens no camera for a page, a phone does.
    await js('delete HTMLInputElement.prototype.capture; 0'); await press(button('Take')); await until(said + ".endsWith('no camera.')")
    await js("Object.defineProperty(HTMLInputElement.prototype, 'capture', { value: '', configurable: true, writable: true }); picks(1)"); await press(button('Take')); await until(said + ".endsWith(' missed 0.')")
    assert.deepEqual([await js('asked'), await js('seen()')], [[false, 'image/*', 'environment'], ['image/jpeg,60,40,false']])
  },
  async 'messages are shown once the user agrees, and the app hears what became of them'() {
    await load(url + 'shared'); await at('/shared', 'Shared')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent"
    await js(`{ window.made = []; class Made extends EventTarget { static permission = 'default'; static async requestPermission() { return Made.permission = await new Promise(d => { window.says = d }) } constructor(title, o) { super(); Object.assign(this, { title, ...o }); made.push(this); setTimeout(() => this.dispatchEvent(new Event('show'))) } close() { this.closed = true; setTimeout(() => this.dispatchEvent(new Event('close'))) } } window.Notification = Made } 0`)
    // Taken back before the user has said anything: it never comes.
    await press(button('Tell')); await until('!!window.says'); await press(button('Take back')); await js("says('granted')"); await sleep(150)
    assert.deepEqual([await js('made.length'), await js(said)], [0, ''])
    await press(button('Tell')); await until(said + " === 'shown tea.'"); assert.deepEqual(await js('[made[0].title, made[0].tag, made[0].silent]'), ['Tea is ready', 'tea', false])
    await js("made[0].dispatchEvent(new Event('click'))"); await until(said + " === 'shown tea.opened tea.'"); await sleep(100)
    await press(button('Tell')); await until(said + ".endsWith('opened tea.shown tea.')"); await js('made[1].close()'); await until(said + ".endsWith('.dismissed tea.')")
    await press(button('Tell')); await until('made.length === 3'); await sleep(100); await press(button('Take back')); await sleep(100); assert(await js('made[2].closed')); assert(await js(said + ".endsWith('.dismissed tea.shown tea.')"))
    await js("Notification.permission = 'denied'"); await press(button('Tell')); await until(said + ".endsWith('.The user does not want messages of this page.')")
  },
  async 'numbers, dates and names are written as the systems write them'() {
    await load(url + 'shared'); await at('/shared', 'Shared')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent"
    await press(button('Formats')); await until(said + " !== ''"); assert.equal(await js(said), 'as every system.')
    // Each is a question to the browser. One that waits for them would see it.
    const took = await js(`new Promise(done => { const from = performance.now(), b = ${button('Many')}, look = () => /\\.\\d+\\.$/.test(${said}) ? done(performance.now() - from) : setTimeout(look); b.click(); look() })`)
    console.log(`     10000 numbers: ${Math.round(took)} ms`); assert(took < 1000, `${took} ms`)
  },
  async 'the app knows where it is once the user agrees, and why not otherwise'() {
    await load(url + 'shared'); await at('/shared', 'Shared')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent", { origin } = new URL(url)
    const may = setting => b.tell('Browser.setPermission', { origin, permission: { name: 'geolocation' }, setting }), stand = (latitude, longitude, accuracy) => b.tell('Emulation.setGeolocationOverride', { latitude, longitude, accuracy })
    await may('denied'); await press(button('Follow')); await until(said + ".startsWith('looking.Refused: ')".replace('Refused', 'Kind.Refused'))
    await may('granted'); await stand(35.5, 139.5, 20); await press(button('Follow')); await until(said + ".endsWith('looking.at 35.5 139.5 20.0.')")
    // Not worth telling, and then it is.
    const before = await js(said); await stand(35.5001, 139.5, 20); await sleep(300); assert.equal(await js(said), before)
    await stand(35.51, 139.5, 20); await until(said + ".endsWith('.at 35.51 139.5 20.0.')")
    await press(button('Lose')); await until(said + ".endsWith('.looking.')"); await stand(36, 139.5, 20); await sleep(300); assert(await js(said + ".endsWith('.looking.')"))
    await b.tell('Emulation.clearGeolocationOverride')
  },
  async 'a sound is played to its end, and one that cannot be says so'() {
    await load(url + 'sounds'); await at('/sounds', 'Sounds')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent", draft = "document.querySelector('#app input[aria-label=\"Draft\"]')"
    const write = async text => { await js(`{ const i = ${draft}; i.value = ${text}; i.dispatchEvent(new InputEvent('input', { bubbles: true })) } 0`); await sleep(100) }
    // A second of silence.
    await js(`{ const n = 8000, b = new DataView(new ArrayBuffer(44 + n)), w = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)))
      w(0, 'RIFF'); b.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); w(36, 'data'); b.setUint32(40, n, true)
      for (let i = 0; i < n; i++) b.setUint8(44 + i, 128)
      window.still = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' })) } 0`)
    await write('still'); await press(button('Load')); await until(said + ".endsWith('Paused 1.0.')")
    await press(button('Play')); await until(said + ".endsWith('Playing 1.0.')"); await press(button('Pause')); await until(said + ".endsWith('Paused 1.0.')")
    await press(button('Play')); await press(button('To the end')); await until(said + ".endsWith('Ended 1.0.')")
    await press(button('Close')); await until(said + ".endsWith('Missing 0.0.')")
    await write("'data:audio/mpeg;base64,AAAA'"); await press(button('Load')); await until(said + ".endsWith('Missing 0.0.Kind.Missing 0.0.')")
    await write("'/Users/somebody/tea.mp3'"); await press(button('Load')); await sleep(100); await press(button('Look')); await until(said + ".endsWith('Missing 0.0.'.repeat(3))".replace("'Missing 0.0.'", "'Kind.Missing 0.0.'"))
    await press(button('Record')); await until(said + ".endsWith('.Kind.Missing.')")
  },
  async 'the browser reads aloud and writes down what it hears, or says why not'() {
    await load(url + 'sounds'); await at('/sounds', 'Sounds')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent", draft = "document.querySelector('#app input[aria-label=\"Draft\"]')"
    const write = async text => { await js(`{ const i = ${draft}; i.value = ${JSON.stringify(text)}; i.dispatchEvent(new InputEvent('input', { bubbles: true })) } 0`); await sleep(100) }
    // Nothing is to be heard in the room, and no microphone opened.
    await js(`{ window.lines = []; let voices = [{ lang: 'en-US' }]
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text } }
      const s = Object.assign(new EventTarget(), { getVoices: () => voices, speak: u => lines.push(u), cancel: () => { window.cut = lines.length } })
      Object.defineProperty(window, 'speechSynthesis', { value: s, configurable: true })
      window.none = () => { voices = [{ lang: 'de-DE' }] } } 0`)
    const long = 'One sentence that is not very long at all but has some words. '.repeat(8)
    await write(long); await press(button('Read')); await until(said + ".endsWith('Preparing.')")
    assert.deepEqual(await js('[lines.length > 2, lines.every(l => l.text.length <= 200), lines.map(l => l.text).join(""), lines[0].lang, lines[0].rate]'), [true, true, await js(draft + '.value'), 'en-US', 2])
    await js('lines[0].onstart()'); await until(said + ".endsWith('Reading.')"); await js('lines[0].onend()'); await sleep(100); assert(await js(said + ".endsWith('Reading.')"))
    await js('lines.at(-1).onend()'); await until(said + ".endsWith('Silent.')")
    await press(button('Read')); await js('lines.at(-1).onstart()'); await until(said + ".endsWith('Reading.')"); await press(button('Hush')); await until(said + ".endsWith('Silent.')"); assert.equal(await js('cut'), await js('lines.length'))
    await js("lines.at(-1).onerror({ error: 'interrupted' })"); await sleep(100); assert(await js(said + ".endsWith('Silent.')"))
    await press(button('Read')); await js("lines.at(-1).onerror({ error: 'not-allowed' })"); await until(said + ".endsWith('NotNow.')")
    await js('none()'); await press(button('Read')); await until(said + ".endsWith('Kind.Missing.')")

    await js(`{ class Fake extends EventTarget { start() { window.ear = this; this.does('start') } stop() { this.does('end') } abort() { this.gone = true } does(what, more) { setTimeout(() => this.dispatchEvent(Object.assign(new Event(what), more))) } }
      window.SpeechRecognition = window.webkitSpeechRecognition = Fake } 0`)
    await press(button('Listen')); await until(said + ".endsWith('.began.')")
    await js("ear.does('result', { results: [[{ transcript: 'two' }], [{ transcript: ' cups' }]] })"); await until(said + ".endsWith('.words two cups.')")
    await press(button('Enough')); await until(said + ".endsWith('.over.')")
    await press(button('Listen')); await until(said + ".endsWith('.began.')"); await js("ear.does('error', { error: 'not-allowed' }); ear.does('end')"); await until(said + ".endsWith('.over Kind.Refused.')")
    // What is said is not to leave the device, and this browser cannot promise that.
    await press(button('Listen alone')); await until(said + ".endsWith('.over Kind.Missing.')")
  },
  async 'the browser shows what plays, and its keys reach the app'() {
    await load(url + 'sounds'); await at('/sounds', 'Sounds')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent"
    await js("{ window.keys = {}; const set = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession); navigator.mediaSession.setActionHandler = (what, f) => { set(what, f); keys[what] = f } } 0")
    await press(button('Keys')); await press(button('Show')); await until("navigator.mediaSession.metadata?.title === 'Harbour'"); assert.equal(await js('navigator.mediaSession.playbackState'), 'playing')
    await js("keys.pause({ action: 'pause' }); keys.seekto({ action: 'seekto', seekTime: 30.5 }); keys.nexttrack({})"); await until(said + ".includes('Pause') && " + said + ".includes('GoTo { 0: 30.5 }') && " + said + ".includes('Next')")
    await press(button('Hide')); await until('navigator.mediaSession.metadata === null'); assert.deepEqual(await js('Object.values(keys)'), [null, null, null, null, null])
  },
  async 'game controllers are there with their buttons, and shake'() {
    await load(url + 'sounds'); await at('/sounds', 'Sounds')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent", hears = async (words, why) => { try { await until(`${said}.endsWith(${JSON.stringify(words + '.')})`, why) } catch (e) { throw new Error(`${e.message}\n     it says ${await js(said + '.slice(-300)')}`) } }
    await js(`{ window.felt = []
      const motor = { effects: ['dual-rumble'], playEffect: (what, how) => { let done; const p = new Promise(d => { done = d }); felt.push({ what, ...how, done }); return p }, reset: async () => { felt.push('still') } }
      window.pad = (index, id, mapping, axes, down, m = null) => ({ index, id, mapping, connected: true, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ value: down.includes(i) ? 1 : 0, pressed: down.includes(i) })), vibrationActuator: m })
      window.there = [null, pad(1, 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'standard', [0.25, 1, 0, -0.5], [0, 8, 9, 12, 16], motor)]
      navigator.getGamepads = () => there
      window.tells = (what, gamepad) => dispatchEvent(Object.assign(new Event(what), { gamepad })) } 0`)
    const sony = 'DualSense Wireless Controller Family.PlayStation 0.25 -1.0 0.0 0.5 true ✕Options↑CreateHome'
    await press(button('Pads')); await sleep(200); assert(!await js(said + ".includes('DualSense')"), 'before anybody follows')
    // It was there before, so there is no event for it.
    await press(button('Hold')); await hears('1 ' + sony, 'the first')
    // Of the layout of this one nothing is known.
    await js("{ const p = pad(0, '057e-2009-Pro Controller', '', [1, 1, 1, 1], [0, 1]); there[0] = p; tells('gamepadconnected', p) } 0")
    await hears('Pro Controller Family.Nintendo 0.0 0.0 0.0 0.0 false ; 1 ' + sony, 'the second')
    await press(button('Shake')); await hears('This controller has nothing that shakes')
    await js("{ const p = there[0]; there[0] = null; tells('gamepaddisconnected', p) } 0"); await hears('.1 ' + sony, 'one is gone')
    await js('felt.length = 0; 0'); await press(button('Shake')); await hears('shaken'); assert.deepEqual(await js('felt.map(f => [f.what, f.duration, f.strongMagnitude, f.weakMagnitude])'), [['dual-rumble', 300, 1, 0]])
    // Longer than a browser does at once, until it is told to stop.
    await js('felt.length = 0; 0'); await press(button('Shake long')); await until('felt.length === 1'); await js("felt[0].done('complete')"); await until('felt.length === 2'); assert.deepEqual(await js('felt.map(f => f.duration)'), [5000, 5000])
    await press(button('Still')); await until("felt.at(-1) === 'still'"); await js("felt[1].done('complete')"); await sleep(100); assert.equal(await js('felt.length'), 3)
    // Another one in its place is another one.
    await js("{ const p = there[1]; there[1] = null; tells('gamepaddisconnected', p); const q = pad(1, 'Xbox Wireless Controller Extended Gamepad', 'standard', [0, 0, 0, 0], [6]); there[1] = q; tells('gamepadconnected', q) } 0")
    await hears('3 Xbox Wireless Controller Family.Xbox 0.0 0.0 0.0 0.0 false LT', 'another one')
    const before = await js(said); await press(button('Let go')); await js("tells('gamepadconnected', there[1])"); await sleep(200); assert.equal(await js(said), before + '.')
  },
  async 'boxes stand among the words of a text, and keep what is in them wherever they go'() {
    await load(url + 'flowing'); await at('/flowing', 'Flowing')
    const p = "document.querySelector('#app p:has(.in-text)')", input = id => `document.querySelector('#app input[aria-label="Field ${id}"]')`, order = () => js(`[...${p}.childNodes].map(e => e.matches('.in-text') ? e.querySelector('input')?.ariaLabel ?? e.textContent : e.textContent)`)
    const words = ' and from the other side of the harbour at '
    assert.deepEqual(await order(), ['The boat goes at ', 'Field 1', words, 'Field 2', words, 'Late', ' every day.'])
    // The words go on beside a box and below it: none of them begins a line because it is another part.
    const lines = await js(`[...${p}.children].map(e => [...e.getClientRects()].map(r => [Math.round(r.x), Math.round(r.y), Math.round(r.right)]))`), left = (await box(p)).x
    assert(lines[2].length > 1 && lines[2][0][0] > lines[1][0][0] && Math.abs(lines[2].at(-1)[0] - left) < 2, JSON.stringify(lines)); assert((await box(p)).width <= 300)
    // Its middle is that of the small letters beside it, and one without a word stands with its letters on their line.
    const base = await js(`((p, make) => { const at = e => { const i = make(); e.before(i); const y = i.getBoundingClientRect().bottom; i.remove(); return y }; return [at(p.children[1]), at(p.children[5]), at(p.children[5].querySelector('span, p').firstChild)] })(${p}, () => Object.assign(document.createElement('i'), { style: 'display:inline-block;width:0;height:0' }))`)
    const one = await box(p + '.children[1]'); assert(Math.abs(base[0] - (one.y + one.height / 2) - 3.7) < 1.5, JSON.stringify([base, one])); assert(Math.abs(base[1] - base[2]) < 1, JSON.stringify(base))
    assert.deepEqual(await js(`[...${p}.children].filter(e => e.matches('.in-text')).map(e => getComputedStyle(e).verticalAlign)`), ['middle', 'middle', 'baseline'])
    // Html written so would be read otherwise: a paragraph ends where a block begins.
    assert.equal(await js(`${p}.querySelectorAll('div, p, hr, h1, h2, h3, h4, h5, h6, form, main, nav, header, footer, aside, section, article, search').length`), 0)
    // Copied are the words alone.
    assert.equal(await js(`(s => { s.selectAllChildren(${p}); const t = s.toString(); s.removeAllRanges(); return t.replace(/\\s+/g, ' ').includes('Press') || t.includes('Late') })(getSelection())`), false)
    await press(input(2)); await b.tell('Input.insertText', { text: 'noon' }); await until(input(2) + ".value === 'noon'")
    await js(`window.was = ${input(2)}; was.setSelectionRange(1, 2); 0`)
    // By the keyboard, as the focus is to stay where it is.
    const go = async (name, first) => { await js(`${button(name)}.click()`); await until(`${p}.querySelector('input').ariaLabel === '${first}'`, name); assert.deepEqual(await js(`[was === ${input(2)}, document.activeElement === was, was.value, was.selectionStart, was.selectionEnd]`), [true, true, 'noon', 1, 2], name) }
    const all = async () => { await go('One before', 'Field 3'); await go('Turned', 'Field 2'); await go('One', 'Field 2'); await go('One before', 'Field 3') }
    // Not every browser can move what has the focus.
    await all(); await js('delete Element.prototype.moveBefore; 0'); await all()
    await press(button('Press 2')); await until("document.querySelector('#app [aria-label=\"Heard\"]').textContent === '2.'")
    // One line, and what is behind it is out of reach.
    await press(button('Short')); await until(`${p}.querySelectorAll('[data-unseated]').length === 3`, 'boxes out of sight')
    // It is cut off, and does not move to show the field that has the focus in a line that is not there.
    assert.deepEqual(await js(`(p => { p.scrollTop = 50; return [p.scrollTop, getComputedStyle(p).overflowY] })(${p})`), [0, 'clip'])
    await press(input(3)); const went = []; for (let i = 0; i < 4; i++) { await key('Tab', 9); went.push(await js("document.activeElement?.ariaLabel ?? document.activeElement?.textContent ?? ''")) }
    assert(!went.some(w => /[12]$/.test(w)), JSON.stringify(went))
    await press(button('Short')); await until(`!${p}.querySelector('[data-unseated]')`)
    // A text that is not as its boxes are: none too many is shown, and nothing breaks.
    assert.deepEqual(await js('[...ui_web.page.skipped].filter(s => /box/.test(s))'), [])
  },
  async 'one of a few is chosen by the pointer and by the arrows, and the app has the last word'() {
    await load(url + 'told'); await at('/told', 'Told')
    const one = name => `[...document.querySelectorAll('#app [role=radiogroup] > [role=radio]')].find(e => e.textContent === '${name}')`, on = "document.querySelector('#app [role=radio][aria-checked=true]')?.textContent ?? ''"
    assert.equal(await js(on), '')
    await press(one('Week')); await until(on + " === 'Week'")
    await js(one('Week') + '.focus()')
    await key('ArrowRight', 39); await until(on + " === 'Month'"); await key('ArrowDown', 40); await until(on + " === 'Day'"); await key('ArrowLeft', 37); await until(on + " === 'Month'")
    assert.deepEqual(await js("[document.activeElement.textContent, [...document.querySelectorAll('#app [role=radio]')].map(e => e.tabIndex)]"), ['Month', [-1, -1, 0]])
    await b.shot(folder + '/told.png')
  },
  async 'what stands where a thing was that flew away is seen'() {
    const seen = "[...document.querySelectorAll('#app [role=switch]')].map(e => !!e.closest('[data-flying]'))"
    for (let i = 0; i < 2; i++) {
      const flew = await during(still, async () => { await press(button('Short')); await sleep(80); assert.deepEqual(await js(seen), [false, false]) })
      assert(flew.some(n => n > 0) && flew.at(-1) === 0, 'the mark flies')
    }
  },
  async 'what lies in a scroll is as large as it is, also if it cuts off what is outside of it'() { assert.equal((await box(named('Band'))).height, 60) },
  async 'an address that ends in a name leads to what has it, and stays so'() {
    const top = n => js(`document.getElementById('line-${n}').getBoundingClientRect().top - ${named('Long')}.getBoundingClientRect().top`)
    const there = async n => { await until(`location.hash === '#line-${n}'`, n); await sleep(150); near(await top(n), 0) }
    await load(url + 'told#line-20'); await at('/told', 'Told'); await there(20)
    await b.reload(); await at('/told', 'Told'); await there(20)
    const before = await js('history.length')
    await js("ui_web.page.history.open(document.baseURI.replace(/[^/]*$/, '') + 'told#line-5')"); await there(5)
    assert.equal(await js('history.length'), before + 1)
    await js('history.back()'); await there(20)
    // Nothing has this name: the page is where it was.
    await js("ui_web.page.history.open(document.baseURI.replace(/[^/]*$/, '') + 'told#nobody')"); await until("location.hash === '#nobody'"); near(await top(20), 0)
    await load(url + 'told'); await at('/told', 'Told')
  },
  async 'a movement is told as it begins, with where it was, and once it stands still, and a jump is none'() {
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent", long = named('Long'), r = await box(long)
    await press(button('Bring')); await sleep(400); assert.equal(await js(said), '')
    const from = await js(long + '.scrollTop'); assert(from > 500, `${from}`)
    const wheel = by => b.tell('Input.dispatchMouseEvent', { type: 'mouseWheel', x: r.x + 40, y: r.y + 40, deltaX: 0, deltaY: by })
    await wheel(-60); await sleep(60); await wheel(-60); await until(said + ".includes('rests')")
    const to = await js(long + '.scrollTop'); assert(to < from - 60)
    assert.equal(await js(said), `goes ${Math.trunc(from)}.rests ${Math.trunc(to)}.`)
    // The page that is made anew has another place, and nobody moved.
    await js(long + ".scrollTo({ top: 0, behavior: 'smooth' })"); await until(said + ".endsWith('rests 0.')")
    assert.equal(await js(said), `goes ${Math.trunc(from)}.rests ${Math.trunc(to)}.goes ${Math.trunc(to)}.rests 0.`)
  },
  async 'a line says how much was read'() {
    const line = named('Read') + '.firstElementChild', wide = async () => Math.round((await box(line)).width), go = y => js(`${named('Long')}.scrollTo({ top: ${y}, behavior: 'instant' })`)
    // 40 lines of 24 in a window of 120.
    const seen = []; for (const y of [0, 420, 840, 900]) { await go(y); await sleep(120); seen.push(await wide()) }
    assert.deepEqual(seen, [0, 150, 300, 300]); assert.equal((await box(line)).x, (await box(named('Read'))).x)
    await go(0); await sleep(300)
  },
  async 'a row that was seen does not come in again'() {
    const rows = named('Rows'), go = y => js(`${rows}.scrollTo({ top: ${y}, behavior: 'instant' })`), waits = () => js(`[...${rows}.querySelectorAll('[data-unseen]')].map(e => e.textContent)`)
    const plays = () => js(`[...${rows}.querySelectorAll('span')].filter(e => ['Row 0', 'Row 1', 'Row 2'].includes(e.textContent)).map(e => getComputedStyle(e).opacity).join()`)
    await sleep(400); assert.equal(await plays(), '1,1,1'); assert((await waits()).length > 0)
    await go(4000); await until(`${rows}.textContent.includes('Row 100')`); await sleep(100); assert.equal(await plays(), '')
    // As soon as they are there.
    await js(`{ window.met = []; const e = ${rows}, f = () => { const s = [...e.querySelectorAll('span')].find(x => x.textContent === 'Row 1'); if (s) met.push(getComputedStyle(s).opacity); if (met.length < 5) requestAnimationFrame(f) }; f() } 0`)
    await go(0); await until('met.length === 5'); assert.deepEqual(await js('[...new Set(met)]'), ['1'])
  },
  async 'a folder that is let go is listed'() {
    await load(url + 'given'); await at('/given', 'Given')
    const said = "document.querySelector('#app [aria-label=\"Heard\"]').textContent"
    await js(`{ const file = (name, text) => ({ isDirectory: false, name, file: done => done(new File([text], name)) }), folder = (name, ...all) => ({ isDirectory: true, name, createReader: () => ({ readEntries: done => setTimeout(() => done(all.splice(0, 1))) }) })
      DataTransferItem.prototype.webkitGetAsEntry = () => folder('Docs', file('b.txt', 'bb'), folder('Old', file('x.txt', 'x')), file('A.txt', 'a')) } 0`)
    await js(`(e => { const d = new DataTransfer(); d.items.add(new File([], 'Docs')); const r = e.getBoundingClientRect(); e.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, composed: true, dataTransfer: d, clientX: r.x + 5, clientY: r.y + 5 })) })(${named('Place')})`)
    await until(said + ".includes('A.txt:1 b.txt:2 Old/.')")
  },
  async 'more is asked for when the end comes near, once for each end'() {
    await load(url + 'near'); await at('/near', 'Near')
    const list = "[...document.querySelectorAll('#app [aria-label=\"Rows\"]')].at(-1)", rows = () => js(`${list}.textContent.match(/Row/g).length`), to = y => js(`${list}.scrollTo({ top: ${y}, behavior: 'instant' })`)
    assert.equal(await rows(), 20); await to(80); await sleep(200); assert.equal(await rows(), 20)
    await to(130); await until(`${list}.textContent.includes('Row 39')`); await sleep(200); assert.equal(await rows(), 40)
  },
  async 'with one popover open a press on the button of another opens that one'() {
    await press(button('Left')); await until("document.querySelector('#app [popover]')?.textContent === 'It is Left'"); await sleep(300)
    await press(button('Right')); await until("[...document.querySelectorAll('#app [popover]:not([data-leaving])')].map(e => e.textContent).join() === 'It is Right'"); await sleep(300)
    await press(button('Right')); await until("!document.querySelector('#app [popover]:not([data-leaving])')")
  },
  async 'what lies beside something without a box of its own is beside what is in it, or around it'() {
    await load(url + 'boxes'); await at('/boxes', 'Boxes')
    const of = name => box(`document.querySelector('#app [aria-label="${name}"]')`)
    for (const name of ['first', 'second', 'third']) {
      const [a, b] = [await of(name), await of('of ' + name)]
      assert(Math.abs(a.x - b.x) < 1 && Math.abs(b.y - a.bottom - 4) < 1, `${name}: ${JSON.stringify([a, b])}`)
    }
  },
  async 'an upright slider has its lowest at the bottom, for the pointer and for keys, and is found by its name for tests'() {
    await load(url + 'boxes'); await at('/boxes', 'Boxes')
    const mast = "document.querySelector('[data-testid=mast]')", r = await box(mast)
    assert.deepEqual([await js(mast + ".getAttribute('aria-orientation')"), r.height > 100 && r.height > 3 * r.width], ['vertical', true], JSON.stringify(r))
    const press = async y => { for (const kind of ['mousePressed', 'mouseReleased']) await b.mouse(kind, r.x + r.width / 2, r.y + y); await sleep(200); return js(mast + '.valueAsNumber') }
    const low = await press(r.height - 12), high = await press(12)
    assert(low < 15 && high > 85, `${low} below, ${high} above`)
    await key('ArrowDown', 40); await sleep(200); assert.equal(await js(mast + '.valueAsNumber'), high - 1)
  },
  async 'the header of a group stays at the top until the next one takes its place, and a list goes back to where it begins'() {
    const list = named('Groups') + ".closest('.scroll')", head = n => js(`${named('Head ' + n)}.getBoundingClientRect().y - ${list}.getBoundingClientRect().y`), go = y => js(`${list}.scrollTo({ top: ${y}, behavior: 'instant' })`)
    await go(400); await sleep(100); near(await head(0), 0); assert(await head(1) > 120)
    await go(1000); await sleep(100); near(await head(1), 0)
    // It is over the one before, and over the rows.
    assert.equal(await js(`(r => document.elementFromPoint(r.x + 20, r.y + 10).closest('[aria-label]').ariaLabel)(${list}.getBoundingClientRect())`), 'Head 1')
    const seen = (await during(list + '.scrollTop', () => press(button('Again'))))
    assert.equal(seen.at(-1), 0); assert(new Set(seen).size > 5, 'it is seen on its way: ' + [...new Set(seen)].join())
    // Who takes hold of it stays there.
    await go(1000); await press(button('Again')); await until(list + '.scrollTop < 350', 'that it goes')
    const at = await box(list); await b.mouse('mouseWheel', at.x + 20, at.y + 60, { deltaX: 0, deltaY: 40 }); await sleep(1000)
    assert(await js(list + '.scrollTop') > 0, 'the wheel has the last word')
  },
  async 'what a drag has no room for goes to what scrolls around it'() {
    const shelf = named('Shelf') + ".closest('.scroll')", held = named('Held') + '.textContent', r = await box(shelf), [x, y] = [r.x + 170, r.y + 40]
    await b.mouse('mousePressed', x, y)
    for (let i = 1; i <= 15; i++) { await b.mouse('mouseMoved', x - i * 10, y, { buttons: 1 }); await sleep(16) }
    await sleep(150)
    const own = Number(await js(held)), on = await js(shelf + '.scrollLeft')
    // 150 in all: 30 are its own, and the 10 or so after which the other one has it are not made up for with a jump.
    near(own, -30); assert(on > 80 && on < 121, 'scrolled ' + on)
    // Back: first what went last.
    for (let i = 14; i >= 0; i--) { await b.mouse('mouseMoved', x - i * 10, y, { buttons: 1 }); await sleep(16) }
    await sleep(150); near(await js(shelf + '.scrollLeft'), 0); near(Number(await js(held)), 0)
    await b.mouse('mouseReleased', x, y)
  },
  async 'an app hears which keys are held, and how a pen is pressed at each point'() {
    await load(url + 'boxes'); await at('/boxes', 'Boxes')
    const keys = named('Keys') + '.textContent', ink = named('Ink') + '.textContent'
    const shift = (type, modifiers) => b.tell('Input.dispatchKeyEvent', { type, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers })
    assert.equal(await js(keys), 'keys ')
    await shift('rawKeyDown', 8); await until(keys + " === 'keys shift '")
    await shift('keyUp', 0); await until(keys + " === 'keys '")
    await shift('rawKeyDown', 8); await until(keys + " === 'keys shift '")
    await js("window.dispatchEvent(new Event('blur'))"); await until(keys + " === 'keys '")
    await shift('keyUp', 0)
    await js(named('Ink') + ".scrollIntoView({ block: 'center' })"); await sleep(100)
    const r = await box(named('Ink')), pen = (type, x, more) => b.mouse(type, r.x + x, r.y + 30, { pointerType: 'pen', buttons: 1, ...more })
    await pen('mousePressed', 20, { force: 0.25, tiltX: 10, tiltY: -20 }); await pen('mouseMoved', 40, { force: 0.5, modifiers: 8 })
    await until(ink + ".endsWith('shift 50.0/0.0/0.0')")
    assert((await js(ink)).startsWith('25.0/10.0/-20.0, '), await js(ink))
    await b.mouse('mouseReleased', r.x + 40, r.y + 30, { pointerType: 'pen' })
    await b.mouse('mousePressed', r.x + 20, r.y + 30); await b.mouse('mouseMoved', r.x + 30, r.y + 30, { buttons: 1 }); await until(ink + " === 'none, none'")
    await b.mouse('mouseReleased', r.x + 30, r.y + 30)
    // All points between two frames, of a pen that was turned around. Of the class that is none somebody is told once.
    const before = b.logs.length
    await js(`(() => { const e = ${named('Ink')}, at = (type, x, more) => new PointerEvent(type, { pointerId: 7, isPrimary: true, pointerType: 'pen', bubbles: true, composed: true, cancelable: true, buttons: 33, clientX: ${r.x} + x, clientY: ${r.y + 30}, pressure: x / 100, ...more })
      e.dispatchEvent(at('pointerdown', 10)); e.dispatchEvent(at('pointermove', 40, { coalescedEvents: [at('pointermove', 20), at('pointermove', 30), at('pointermove', 40)] })); e.dispatchEvent(at('pointerup', 40)) })()`)
    await until(ink + " === '10.0/0.0/0.0, 20.0/0.0/0.0, 30.0/0.0/0.0, 40.0/0.0/0.0'"); await sleep(100)
    assert.deepEqual(b.logs.splice(before), ['there is no class "truncte", in "text-sm truncte"'])
  },
  async 'what is selected across texts is copied as in a window of ours, with the rows of a list that are gone'() {
    await load(url + 'across'); await at('/across', 'Across')
    await js("document.addEventListener('copy', e => { window.copied = e.defaultPrevented ? [e.clipboardData.getData('text/plain'), e.clipboardData.getData('text/html')] : null })")
    const word = text => `[...document.querySelectorAll('#app *')].find(e => !e.children.length && e.textContent === '${text}').firstChild`
    const select = (a, i, b, j) => js(`getSelection().setBaseAndExtent(${word(a)}, ${i}, ${word(b)}, ${j})`)
    const copy = async () => { await js('window.copied = undefined'); const how = { key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, modifiers: mac ? 4 : 2 }; await b.tell('Input.dispatchKeyEvent', { type: 'keyDown', ...how, commands: ['copy'] }); await b.tell('Input.dispatchKeyEvent', { type: 'keyUp', ...how }); await until('window.copied !== undefined', 'a copy'); return js('window.copied') }
    const mac = await js('/Mac/.test(navigator.userAgent)'), rows = (from, to) => Array.from({ length: to - from }, (_, i) => `row ${from + i}`)
    const above = 'rst\n\nGo bold there\nleft RIGHT\none 0\ttwo 0\none 1\ttwo 1'
    await select('First', 2, 'two 1', 5)
    assert.deepEqual(await copy(), [above, '<p>rst</p><p>Go <strong>bold</strong><a href="https://a.example"> there</a><br>left RIGHT</p><table><tr><td>one 0</td><td>two 0</td></tr><tr><td>one 1</td><td>two 1</td></tr></table>'])
    // From the first text to the last, over all of a list.
    await select('First', 2, 'last', 4)
    const [all, html] = await copy()
    assert.equal(all, [above, ...rows(0, 1200), 'last'].join('\n')); assert(html.includes('<br>row 699<br><strong>row 700</strong><br>row 701<br>'))
    // Entries with a sign before them, two of them further in.
    await select('last', 0, 'Go', 2)
    assert.deepEqual(await copy(), ['last\n1. Take\n• boots\n• a map\n2. Go', '<p>last</p><ol><li>Take<ul><li>boots</li><li>a map</li></ul></li><li>Go</li></ol>'])
    // By hand, from a row that goes out of sight to one that is not there yet.
    const list = named('Lines'), r = await box(list), drag = async (y, to, far) => {
      await b.mouse('mousePressed', r.x + 1, r.y + y); await b.mouse('mouseReleased', r.x + 1, r.y + y); await sleep(600)
      await b.mouse('mousePressed', r.x + 1, r.y + y); await b.mouse('mouseMoved', r.x + 12, r.y + y + 1, { buttons: 1 })
      await js(`${list}.scrollTo({ top: ${to}, behavior: 'instant' })`); await sleep(400)
      await b.mouse('mouseMoved', r.x + 200, r.y + far, { buttons: 1 }); await b.mouse('mouseReleased', r.x + 200, r.y + far); await sleep(300)
    }
    await drag(30, 3000, 50)
    assert.equal((await copy())[0], rows(1, 153).join('\n'))
    // Both ends stay while something else is in sight.
    await js(`${list}.scrollTo({ top: 12000, behavior: 'instant' })`); await sleep(400)
    assert.equal((await copy())[0], rows(1, 153).join('\n'))
    // Another one in the same list, upwards, from before a row to behind another.
    await drag(50, 11000, 30)
    assert.equal((await copy())[0], rows(552, 602).join('\n'))
    // Beyond the box it is the browser's, and so is what is in it alone where nothing says `select-text`.
    await select('last', 0, 'Outside', 3); assert.equal(await copy(), null)
    await js('getSelection().removeAllRanges()'); await sleep(300)
    assert(!(await js(`${list}.textContent`)).includes('row 1row'), 'the row at the beginning may go again')
  },
  async 'what is selected is dragged away as it is copied, and what the app drags goes first'() {
    const word = text => `[...document.querySelectorAll('#app *')].find(e => !e.children.length && e.textContent === '${text}').firstChild`
    const select = (a, i, b, j) => js(`getSelection().setBaseAndExtent(${word(a)}, ${i}, ${word(b)}, ${j})`)
    // Chrome stays in a drag that a test took from it until the page is another.
    const again = async () => {
      await load(url + 'across'); await at('/across', 'Across')
      await js("document.addEventListener('dragstart', e => { const d = e.dataTransfer; window.carried = e.defaultPrevented ? null : [d.getData('text/plain'), d.getData('text/html'), d.effectAllowed, d.types.length] })")
    }
    const copied = () => js("(() => { const d = new DataTransfer(); document.querySelector('#app [data-u]').dispatchEvent(new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true })); return [d.getData('text/plain'), d.getData('text/html')] })()")
    /** Presses on it and goes away. On a Mac a browser drags only after a moment. */
    const carry = async (on, done = true) => {
      const r = await box(on), [x, y] = [r.x + 6, r.y + 10]
      await js('window.carried = undefined')
      await b.mouse('mousePressed', x, y); await sleep(400)
      for (let i = 1; i < 6; i++) { await b.mouse('mouseMoved', x + 5 * i, y + 2 * i, { buttons: 1 }); await sleep(30) }
      if (done) { await b.mouse('mouseReleased', x + 25, y + 10); await sleep(200) }
      return js('window.carried')
    }
    await b.tell('Input.setInterceptDrags', { enabled: true })
    try {
      await again(); await select('First', 0, 'last', 4); await sleep(300)
      const whole = await copied(), got = await carry(named('Before'), false)
      assert.deepEqual(got, [...whole, 'copy', 2]); assert(got[0].endsWith('\nrow 1198\nrow 1199\nlast') && got[0].includes('left RIGHT\none 0\ttwo 0'), got[0].slice(0, 99))
      // Into a field of the app. What was selected is still there, and still selected.
      const field = await box(named('Here')), to = { x: field.x + 20, y: field.y + 10 }
      for (const type of ['dragEnter', 'dragOver', 'drop']) await b.tell('Input.dispatchDragEvent', { type, ...to, data: { items: [{ mimeType: 'text/plain', data: 'rst left' }], dragOperationsMask: 1 } })
      await until(`${named('Here')}.value === 'rst left'`, 'the words in the field'); assert.equal(await js(`${named('Before')}.textContent`), 'First')
      // A list that does not say what is in its rows: rather nothing than something with a hole in it.
      await again(); await select('First', 0, 'last', 4); await sleep(300)
      await js("{ const p = window.ui_web.page, was = p.tell.bind(p); p.tell = (uid, e) => e[0] === 'chosen_rows' && e[1][2][0] !== '0' ? undefined : was(uid, e) }")
      assert.equal(await carry(named('Before')), null)
      // Not moved, it is a press, and nothing is selected any more.
      await again(); await select('First', 0, 'left', 4); await sleep(300)
      const r = await box(named('Before')); await b.mouse('mousePressed', r.x + 6, r.y + 10); await b.mouse('mouseReleased', r.x + 6, r.y + 10); await sleep(200)
      assert(await js('getSelection().isCollapsed'))
      // In something that the app drags: words are selected first, and then go along with it.
      await again()
      const heard = `${named('Chose')}?.textContent ?? ''`, was = await js(heard)
      await carry(named('Carried')); assert.equal(await js(heard), was); assert((await js('String(getSelection())')).length > 1, 'it is selected')
      await select('Carried along', 0, 'Carried along', 13); await sleep(300)
      assert.equal(await carry(named('Carried')) ?? null, null); await until(`(${heard}) !== ${JSON.stringify(was)}`, 'the app drags')
    } finally { await b.tell('Input.setInterceptDrags', { enabled: false }) }
  },
  async 'an app hears what was selected across texts, and when nothing is any more'() {
    await load(url + 'across'); await at('/across', 'Across')
    const word = text => `[...document.querySelectorAll('#app *')].find(e => !e.children.length && e.textContent === '${text}').firstChild`
    const select = (a, i, b, j) => js(`getSelection().setBaseAndExtent(${word(a)}, ${i}, ${word(b)}, ${j})`)
    // It may be where the last one left it.
    await js(`${named('Lines')}.scrollTo({ top: 0, behavior: 'instant' })`); await until(`${named('Lines')}.textContent.includes('row 3')`, 'the first rows')
    const told = `${named('Told')}?.textContent`, says = (what, why) => until(`(${told} ?? '').match(${what})`, why)
    await select('First', 2, 'First', 5); await says('/^3 from - to - at \\d+ \\d 1?\\d \\d+$/', 'what is selected of one text')
    // All of a list, with the rows that are not there.
    const rows = Array.from({ length: 1200 }, (_, i) => `row ${i}`).join('\n').length
    await select('First', 0, 'last', 4); await says(`/^${'First\n\nGo bold there\nleft RIGHT\none 0\ttwo 0\none 1\ttwo 1\n'.length + rows + '\nlast'.length} from - to - /`, 'everything')
    // Backwards the first row is still the first.
    await select('row 3', 2, 'row 1', 0); await says('/^14 from k1 to k3 at /', 'rows')
    await js('getSelection().removeAllRanges()'); await says('/^nothing$/', 'that nothing is')
    // The place in the box does not depend on where the page is scrolled to, and what the box is not around says nothing.
    await select('Outside', 0, 'Outside', 3); await sleep(300); assert.equal(await js(told), 'nothing')
  },
  async 'the menu for what is selected has the entries of the app, and that of the app opens elsewhere'() {
    await load(url + 'across'); await at('/across', 'Across')
    const word = text => `[...document.querySelectorAll('#app *')].find(e => !e.children.length && e.textContent === '${text}').firstChild`
    const select = (a, i, b, j) => js(`getSelection().setBaseAndExtent(${word(a)}, ${i}, ${word(b)}, ${j})`)
    const rows = "[...document.querySelectorAll('.platform-menu [role^=menuitem] .says')].map(e => e.textContent)", none = "!document.querySelector('.platform-menu')"
    const right = async (x, y) => { await b.mouse('mousePressed', x, y, { button: 'right' }); await b.mouse('mouseReleased', x, y, { button: 'right' }) }
    const press = async name => { const r = await box(`[...document.querySelectorAll('.platform-menu [role^=menuitem]')].find(e => e.textContent.includes('${name}'))`); await b.mouse('mouseMoved', r.x + 12, r.y + 7); await b.mouse('mouseMoved', r.x + 14, r.y + 8); await b.mouse('mousePressed', r.x + 14, r.y + 8); await b.mouse('mouseReleased', r.x + 14, r.y + 8) }
    const told = `${named('Told')}?.textContent`, chose = `${named('Chose')}?.textContent`
    await js(`${named('Lines')}.scrollTo({ top: 0, behavior: 'instant' })`)
    await js("document.addEventListener('copy', e => { window.copied = e.clipboardData.getData('text/plain') })")
    // Over all of the list, with the rows that are not there.
    await select('First', 0, 'last', 4)
    const length = 'First\n\nGo bold there\nleft RIGHT\none 0\ttwo 0\none 1\ttwo 1\n'.length + Array.from({ length: 1200 }, (_, i) => `row ${i}`).join('\n').length + '\nlast'.length
    await until(`(${told} ?? '').startsWith('${length} ')`, 'what is selected')
    const first = await box(named('Before')), said = await js(told)
    await right(first.x + 8, first.y + 10); await until(`!(${none})`, 'the menu')
    const all = await js(rows); assert.deepEqual(all.slice(1), ['Quote', 'Mark', 'Share']); assert(await js("document.querySelectorAll('.platform-menu [aria-disabled=true]').length === 1"))
    await press('Quote'); await until(`(${chose} ?? '').endsWith('quote ${length} from - to -.')`, 'the entry')
    // It is still selected, and nobody was told otherwise.
    assert.equal(await js(told), said); assert(await js("!getSelection().isCollapsed && " + none))
    // The entry of the browser has what the browser would have copied.
    await right(first.x + 8, first.y + 10); await until(`!(${none})`, 'the menu again'); await press(all[0]); await until('window.copied !== undefined', 'a copy'); assert.equal(await js('window.copied.length'), length)
    // On what is not selected it is the one of the app.
    await select('First', 0, 'First', 3); await sleep(300)
    const last = await box(named('After'))
    await right(last.x + 5, last.y + 10); await until(`!(${none})`, 'the menu of the app'); assert.deepEqual(await js(rows), ['Own'])
    await js("document.querySelector('.platform-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))"); await until(none, 'no menu')
    // The key for a menu, which a browser tells as a press somewhere.
    await select('First', 0, 'First', 3); await sleep(300)
    const asks = `(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true })); const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented })()`
    assert.equal(await js(asks), true); assert.deepEqual((await js(rows)).slice(1), ['Quote', 'Mark', 'Share'])
    await js("document.querySelector('.platform-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))"); await until(none, 'no menu')
    await js('getSelection().removeAllRanges()'); assert.equal(await js(asks), false)
  },
}
const entries = await js('history.length')
await run(b, tests, folder)
