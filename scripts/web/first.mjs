// How long the first page takes on a slow line and a slow machine, to compare two versions of an app: `node scripts/web/first.mjs FOLDER SCRATCH SERVER|- /address [BUTTON]`, after
// `scripts/web.py build` or `pages`. It says when something is seen, when the app goes, and what came before that. With the name of a button: how long after the press, which comes as soon as
// the app goes, a menu or a window is there with all its looks. The middle of five. It is no test: milliseconds are another number on each machine, and only two that ran one after the other tell something.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { alsoEnds, open, sleep } from './browser.mjs'

const [, , folder, scratch, program, address, button] = process.argv, TYPES = { js: 'text/javascript', wasm: 'application/wasm', html: 'text/html', json: 'application/json' }
const LINES = { 'slow 4G': [1.6e6 / 8, 150], 'fast 4G': [9e6 / 8, 60] }, TIMES = Number(process.env.TIMES ?? 5), WIDE = Number(process.env.WIDE ?? 390), SLOW = 4
const OWN = 18931
if (program !== '-') {
  const p = spawn(program, [folder, String(OWN)], { stdio: 'ignore' })
  alsoEnds(() => p.kill())
  for (let i = 0; ; i++) try { await fetch(`http://127.0.0.1:${OWN}/work.js`); break } catch (e) { if (i === 100) throw e; await sleep(50) }
}

// The line is in the server and not in Chrome, which slows a page down but not its threads. All that is on its way shares it.
let line = null, going = [], came = [], last = performance.now(), left = 0
setInterval(() => {
  // By the clock: on a busy machine this comes late, and the line would be slower for it.
  const now = performance.now(), since = now - last
  last = now
  if (!line || !going.length) { left = 0; return }
  // A piece for each in turn.
  for (left += line[0] * since / 1000; left > 0 && going.length;) {
    const g = going.shift(), n = Math.min(1400, g.data.length - g.at)
    g.to.write(g.data.subarray(g.at, g.at + n)); g.at += n; left -= n
    if (g.at < g.data.length) going.push(g); else { g.to.end(); came.push([g.name, g.data.length]) }
  }
}, 5)
const server = createServer(async (q, a) => {
  // One in a folder by its mark is the same as the one beside it, which is packed.
  const path = decodeURIComponent(q.url.split('?')[0]).slice(1).replace(/^f\/[0-9a-f]{16}\//, ''), page = !/\.\w+$/.test(path), name = page ? `${path || 'index'}.html` : path, file = existsSync(`${folder}/${name}`) ? `${folder}/${name}` : page && program === '-' ? folder + '/index.html' : null
  let data, head = { 'Cache-Control': 'no-store' }
  if (program !== '-' && (page || !file)) {
    const r = await fetch(`http://127.0.0.1:${OWN}${q.url}`, { headers: { accept: q.headers.accept ?? '*/*', 'sec-fetch-dest': q.headers['sec-fetch-dest'] ?? '' } })
    data = Buffer.from(await r.arrayBuffer()); head['Content-Type'] = r.headers.get('content-type') ?? ''
  } else if (!file) { a.writeHead(404); a.end(); return }
  else {
    const packed = existsSync(file + '.br')
    data = readFileSync(packed ? file + '.br' : file); head['Content-Type'] = TYPES[file.split('.').pop()] ?? 'application/octet-stream'
    if (packed) head['Content-Encoding'] = 'br'
  }
  await sleep(line?.[1] ?? 0)
  a.writeHead(200, head)
  going.push({ to: a, data, at: 0, name: path || '/' })
})
await new Promise(done => server.listen(0, '127.0.0.1', done))

// Only what was not there before: a page may have a list of its own.
const OPENED = "[...document.querySelectorAll('[role=menu], [role=listbox], [role=dialog], [role=alertdialog]')]", SHOWN = OPENED + ".some(e => !self.had.has(e) && e.getClientRects().length && !e.matches('.lacks') && !e.querySelector('.lacks'))"
const NOTES = `{ const m = self.marks = {}, f = () => { if (self.ui_web?.page?.tree) { m.goes ??= performance.now(); const name = ${JSON.stringify(button ?? null)}
  if (name) { const e = [...document.querySelectorAll('#app button')].find(e => (e.getAttribute('aria-label') ?? e.textContent).trim() === name); if (!e) m.wrong = 'no button ' + name
    else if (!m.pressed) { self.had = new Set(${OPENED}); m.pressed = performance.now(); const r = e.getBoundingClientRect(), at = { bubbles: true, cancelable: true, button: 0, buttons: 1, pointerId: 1, isPrimary: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }
      e.dispatchEvent(new PointerEvent('pointerdown', at)); e.dispatchEvent(new PointerEvent('pointerup', { ...at, buttons: 0 })); e.click() }
    if (m.pressed && !m.shown && ${SHOWN}) requestAnimationFrame(() => setTimeout(() => m.shown ??= performance.now())) } }
  requestAnimationFrame(f) }; f() }`
const middle = all => Math.round(all.sort((a, b) => a - b)[all.length >> 1])
for (const [name, is] of Object.entries(LINES)) {
  const all = []
  for (let i = 0; i < TIMES; i++) {
    const b = await open('about:blank', scratch, { width: WIDE, touch: WIDE < 600 })
    await b.tell('Emulation.setCPUThrottlingRate', { rate: SLOW })
    await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: NOTES })
    line = is; going = []; came = []
    await b.tell('Page.navigate', { url: `http://127.0.0.1:${server.address().port}${address}` })
    await b.until('marks.goes', 'the app')
    const before = came.slice()
    // All of the app may have to come first, which `until` is too short for.
    for (let more = 3; button; more--) try { await b.until('marks.shown || marks.wrong', 'what the button opens'); break } catch (e) { if (!more) throw e }
    const m = await b.js("({ ...marks, seen: performance.getEntriesByName('first-contentful-paint')[0]?.startTime })")
    if (m.wrong) throw new Error(m.wrong)
    all.push({ ...m, before })
    await b.close()
  }
  const kb = all.at(-1).before.map(([n, size]) => `${n} ${(size / 1024).toFixed(0)}`)
  console.log(`${address} ${name}: seen after ${middle(all.map(m => m.seen))} ms, goes after ${middle(all.map(m => m.goes))} ms (${all.map(m => Math.round(m.goes)).sort((a, b) => a - b).join(' ')})` +
    (button ? `, ${button} shows ${middle(all.map(m => m.shown - m.pressed))} ms after the press (${all.map(m => Math.round(m.shown - m.pressed)).sort((a, b) => a - b).join(' ')})` : '') + `; before: ${kb.join(', ')} KB`)
}
process.exit()
