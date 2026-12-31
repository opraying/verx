// `node telling.mjs APP.wasm [old|window PROGRAM]`: work that says something before it is done, in the thread that a page has for work and with an app that is Wasm, but without a browser: `scripts/web.py work`.
// `window PROGRAM`: in our interpreter instead, by `telling_plain`.
// `old`: as where Wasm cannot stand still, so that work is called again for each answer that takes time.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const [file, how, plain] = process.argv.slice(2)
if (how === 'old') { delete WebAssembly.Suspending; delete WebAssembly.promising } else assert(WebAssembly.Suspending, 'this node has no JSPI')
const { Guest } = await import('../../hosts/web/ui/src/guest.ts'), { Writer } = await import('../../hosts/web/ui/src/bytes.ts'), { answersGuestClockTime, answersGuestHttpRequests, answersGuestRandomChance, answersGuestUiPages } = await import('../../hosts/web/ui/src/wire.gen.ts')
const { ALL, serve } = await import('./telling_server.mjs'), server = await serve(), at = `http://127.0.0.1:${server.port}`
const module = new WebAssembly.Module(readFileSync(file)), sleep = ms => new Promise(done => setTimeout(done, ms))

if (how === 'window') {
  const { spawn } = await import('node:child_process'), code = await new Promise(done => spawn(plain, [file, at], { stdio: 'inherit' }).on('close', done))
  console.log(`     asked for words ${server.now.words} times`)
  process.exit(code ?? 1)
}

// The thread: what it says goes to the page, one after the other.
let page = null
globalThis.self = { postMessage: m => setTimeout(() => page?.hears(m)) }
globalThis.location = new URL('http://localhost/')
await import('../../hosts/web/ui/src/work.ts')
const { chance, time } = await import('../../hosts/web/ui/src/answers.ts'), { requestsElsewhere } = await import('../../hosts/web/ui/src/requests.ts')
const answers = [...answersGuestUiPages({ call: () => ({ is: 'Worked', 0: null }), say: () => false }), ...answersGuestClockTime(time), ...answersGuestRandomChance(chance), ...answersGuestHttpRequests(requestsElsewhere())]
const tell = data => self.onmessage({ data })
tell({ module, url: 'http://localhost/app.wasm', goal: '/', reads: 'en' })

const nobody = { cmd: false, ctrl: false, alt: false, shift: false, clicks: 0n, pen: null }
const around = { width: 800, height: 600, safe: [0, 0, 0, 0], platform: { os: 'Web', kind: 'Desktop', version: { major: 0n, minor: 0n, patch: 0n }, build: 0n, desk: 'Unknown' }, calm: false, strong: false, by_touch: false, keycaps: 'Words', holding: nobody, screens: [], keyboard: null, keys_room: null, buttons: 0, buttons_after: 0, bars: false, heads: false, sent: 0n, count: 0n }
const sight = { around, holds_boxes: true, seen: [], berths: [], selections: [], gateways: [], focus: [], grip: [], knows_gpu: true, own: [], gpu: null }
/** What page.ts does about work, and nothing else. */
class Page {
  static async open() { const p = new Page(); p.guest = await Guest.start(module, null, answers); p.turn({ is: 'Look' }); return p }
  static last = 0
  number = 0n; text = ''; jobs = new Map(); broke = new Map(); said = 0; again = 0
  /** Set to hold back what was heard, as an app that is slow. */
  holds = false; held = []
  turn(poke) {
    const said = this.guest.call({ is: 'Turn', page: this.number, turn: { now: 0n, sight: this.number ? null : sight, pokes: [poke], drawn: 0n, holds: 0n, compares: 0n } })
    const f = said[0]
    this.number = f.page
    if (f.tree_2) this.text = /last .*?\./.exec(new TextDecoder().decode(f.tree_2))?.[0] ?? this.text
    for (const [key, id] of this.jobs) if (!f.jobs.some(j => j.key === key)) { this.jobs.delete(key); tell({ stop: id }) }
    for (const j of f.jobs) if (!this.jobs.has(j.key)) { this.jobs.set(j.key, ++Page.last); this.broke.set(j.key, j.broke); tell({ id: Page.last, work: j.work, lasts: j.lasts, once: j.broke !== null }) }
  }
  on(way) { const w = new Writer(); w.tag(0); w.str(way); this.turn({ is: 'Worked', 0: w.done() }) }
  hears(m) {
    if (m.failed) { this.failed = m.failed; return }
    if (m.id === undefined || ![...this.jobs.values()].includes(m.id)) return
    const key = [...this.jobs].find(([, id]) => id === m.id)[0], broke = this.broke.get(key)
    if (m.again && broke) { this.again++; this.jobs.set(key, ++Page.last); tell({ id: Page.last, work: broke, lasts: false }); return }
    if (m.again) { this.again++; for (const [key, id] of this.jobs) if (id === m.id) this.jobs.delete(key); this.turn({ is: 'Look' }); return }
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
    // Without a Wasm that stands still it was told too much by then to go on like that.
    assert.equal(p.again > 0, how === 'old')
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
  async 'a line that breaks goes on after what the app has, and nothing is lost or comes twice'() {
    const p = page = await Page.open()
    server.now.asked = []
    p.on(`follow ${at}/feed`)
    await p.until('all of them', () => p.text.includes('ended finished'))
    assert.equal(p.text, `last ${ALL}, wrong 0, ended finished.`)
    assert(server.now.asked.length > 7)
    p.on('')
  },
  async 'a line that breaks at once each time is given up'() {
    const p = page = await Page.open()
    p.on(`follow ${at}/stuck`)
    await p.until('its end', () => p.text.includes('ended failed'))
    assert.equal(server.now.stuck, 5)
    p.on('')
  },
  async 'and one that breaks a while later, after the same words'() {
    const p = page = await Page.open()
    server.now.stuck = 0
    // Longer than most of the waits between.
    p.on(`follow ${at}/stuck?after=150`)
    await p.until('its end', () => p.text.includes('ended failed'), 20000)
    assert.equal(server.now.stuck, 5)
    p.on('')
  },
  async 'and an app that takes longer over a word than the line waits does not change that'() {
    const p = page = await Page.open(), hears = p.hears.bind(p)
    p.hears = m => { if (m.said) setTimeout(() => hears(m), 300); else hears(m) }
    server.now.stuck = 0
    p.on(`follow ${at}/stuck`)
    await p.until('its end', () => p.text.includes('ended failed'), 20000)
    assert.equal(server.now.stuck, 5)
    p.on('')
  },
  async 'an answer that is too long to be told all of it again is not asked for twice'() {
    const p = page = await Page.open()
    server.now.words = 0
    p.on(`words ${at}/words?n=200&ms=1&pad=50000`)
    await p.until('its end', () => /ended \w/.test(p.text))
    const last = Number(/last (\d+)/.exec(p.text)[1])
    assert(how === 'old' ? p.text.endsWith('wrong 0, ended broke.') && last > 20 && last < 200 : p.text === 'last 200, wrong 0, ended finished.', p.text)
    assert.equal(server.now.words, 1)
    p.on('')
  },
  async 'a line that says nothing is closed when nobody wants it, and one that is refused says so'() {
    const p = page = await Page.open()
    p.on(`follow ${at}/quiet`)
    await p.until('the first', () => p.text.includes('last 1,'))
    assert.equal(server.now.open, 1)
    p.on('')
    await p.until('its end', () => server.now.open === 0, 1000)
    p.on(`follow ${at}/nothing`)
    await p.until('no', () => p.text.includes('ended refused 404'))
    p.on('')
  },
  async 'a line begins anew, after what the app has, when somebody comes back to it'() {
    const p = page = await Page.open(), is = where => p.turn({ is: 'Heard', 0: { is: 'Presence', 0: where } })
    p.on(`follow ${at}/quiet`)
    await p.until('the first', () => p.text.includes('last 1,'))
    const lines = server.now.quiet.length
    // Another window in front is no reason.
    is('Beside'); is('Front')
    await sleep(50)
    assert.equal(server.now.quiet.length, lines)
    is('Away'); is('Front')
    await p.until('another line', () => server.now.quiet.length === lines + 1 && server.now.open === 1, 1000)
    assert.equal(server.now.quiet.at(-1), 1)
    p.on('')
  },
  async 'an answer that comes word by word is there word by word'() {
    const p = page = await Page.open(), all = Number(process.env.WORDS ?? 400), used = process.cpuUsage()
    let late = 0
    const look = setInterval(() => { late = Math.max(late, server.now.sent - Number(/last (\d+)/.exec(p.text)?.[1] ?? 0)) }, 5)
    server.now.words = server.now.sent = 0
    p.on(`words ${at}/words?n=${all}&ms=${process.env.MS ?? 10}`)
    await p.until('all of them', () => p.text.includes('ended finished'), 600000)
    clearInterval(look)
    assert.equal(p.text, `last ${all}, wrong 0, ended finished.`)
    // It is asked for once: it cannot go on in the middle.
    assert.equal(server.now.words, 1)
    const { user, system } = process.cpuUsage(used)
    return `${((user + system) / 1000 / all).toFixed(2)} ms of processor for each, at most ${late} behind`
  },
}
for (const [name, test] of Object.entries(tests)) { const note = await test(); console.log(`ok   ${how ? `(${how}) ` : ''}${name}${note ? `: ${note}` : ''}`) }
process.exit(0)
