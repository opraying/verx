// `node telling.mjs APP.wasm [old]`: work that says something before it is done, in the thread that a page has for work and with an app that is Wasm, but without a browser: `scripts/web.py work`.
// `old`: as where Wasm cannot stand still, so that work is called again for each answer that takes time.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const [file, how] = process.argv.slice(2)
if (how === 'old') { delete WebAssembly.Suspending; delete WebAssembly.promising } else assert(WebAssembly.Suspending, 'this node has no JSPI')
const { Guest } = await import('../../hosts/web/ui/src/guest.ts'), { Writer } = await import('../../hosts/web/ui/src/bytes.ts'), { answersGuestUiPages } = await import('../../hosts/web/ui/src/wire.gen.ts')
const module = new WebAssembly.Module(readFileSync(file)), sleep = ms => new Promise(done => setTimeout(done, ms))

// The thread: what it says goes to the page, one after the other.
let page = null
globalThis.self = { postMessage: m => setTimeout(() => page?.hears(m)) }
globalThis.location = new URL('http://localhost/')
await import('../../hosts/web/ui/src/work.ts')
const tell = data => self.onmessage({ data })
tell({ module, url: 'http://localhost/app.wasm', goal: '/', reads: 'en' })

const nobody = { cmd: false, ctrl: false, alt: false, shift: false, clicks: 0n, pen: null }
const around = { width: 800, height: 600, safe: [0, 0, 0, 0], platform: { os: 'Web', kind: 'Desktop', version: { major: 0n, minor: 0n, patch: 0n }, build: 0n, desk: 'Unknown' }, calm: false, strong: false, by_touch: false, keycaps: 'Words', holding: nobody, screens: [], keyboard: null, keys_room: null, buttons: 0, buttons_after: 0, bars: false, heads: false, sent: 0n, count: 0n }
const sight = { around, holds_boxes: true, seen: [], berths: [], selections: [], gateways: [], focus: [], grip: [], knows_gpu: true, own: [], gpu: null }
/** What page.ts does about work, and nothing else. */
class Page {
  static async open() { const p = new Page(); p.guest = await Guest.start(module, null, answersGuestUiPages({ call: () => ({ is: 'Worked', 0: null }), say: () => false })); p.turn({ is: 'Look' }); return p }
  static last = 0
  number = 0n; text = ''; jobs = new Map(); most = 0; said = 0
  /** Set to hold back what was heard, as an app that is slow. */
  holds = false; held = []
  turn(poke) {
    const said = this.guest.call({ is: 'Turn', page: this.number, turn: { now: 0n, sight: this.number ? null : sight, pokes: [poke], drawn: 0n, holds: 0n, compares: 0n } })
    const f = said[0]
    this.number = f.page
    if (f.tree_2) this.text = /last .*?\./.exec(new TextDecoder().decode(f.tree_2))?.[0] ?? this.text
    for (const [key, id] of this.jobs) if (!f.jobs.some(j => j.key === key)) { this.jobs.delete(key); tell({ stop: id }) }
    for (const j of f.jobs) if (!this.jobs.has(j.key)) { this.jobs.set(j.key, ++Page.last); tell({ id: Page.last, work: j.work, lasts: j.lasts }) }
  }
  on(way) { const w = new Writer(); w.tag(0); w.str(way); this.turn({ is: 'Worked', 0: w.done() }) }
  hears(m) {
    if (m.failed) { this.failed = m.failed; return }
    if (m.id === undefined || ![...this.jobs.values()].includes(m.id)) return
    if (m.said) {
      this.said++
      if (this.holds) { this.held.push(m); return }
      this.turn({ is: 'Worked', 0: m.said })
      tell({ heard: m.id })
    } else if (m.answer) this.turn({ is: 'Worked', 0: m.answer })
  }
  async until(what, is, ms = 60000) { for (const t = performance.now(); !is(); await sleep(2)) { assert(!this.failed, this.failed); assert(performance.now() - t < ms, `${what}: ${this.text}`) } }
}

const tests = {
  async 'all that work says comes, once and in its order'() {
    const p = page = await Page.open(), t = performance.now()
    p.on('count')
    await p.until('all of them', () => p.text.includes('ended count'))
    assert.equal(p.text, 'last 2000, wrong 0, ended count.')
    return `${((performance.now() - t) / 2000).toFixed(2)} ms for each`
  },
  async 'work waits for an app that is slow, and hears its stop meanwhile'() {
    const p = page = await Page.open()
    p.holds = true
    p.on('count')
    await p.until('the first', () => p.said > 0)
    await sleep(100)
    assert.equal(p.said, 1)
    p.on('')
    await sleep(100)
    assert.equal(p.said, 1)
    // Its place is free, and it begins anew where the app is.
    p.holds = false
    p.on('count')
    await p.until('all of them', () => p.text.includes('ended count'))
    assert.equal(p.text, 'last 2000, wrong 0, ended count.')
  },
  async 'work that lasts leaves room for other work'() {
    const p = page = await Page.open()
    p.holds = true
    p.on('many')
    await p.until('the short one', () => p.text.includes('ended short'))
    await sleep(100)
    assert.equal(p.said, 4)
    p.on('')
  },
}
for (const [name, test] of Object.entries(tests)) { const note = await test(); console.log(`ok   ${how ? `(${how}) ` : ''}${name}${note ? `: ${note}` : ''}`) }
process.exit(0)
