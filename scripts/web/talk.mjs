// `node talk.mjs`: what hosts/web/page sends to an app and does with what comes from it, with an app that stands for one: `scripts/web.py check`. The types are those of e2e/talk.
import assert from 'node:assert/strict'
import { KIND } from '../../e2e/talk/kinds.gen.ts'
import { Reader, Writer } from '../../hosts/web/ui/src/bytes.ts'

const MOST = 1_048_576, soon = () => new Promise(done => setTimeout(done, 5)), quiet = console.error
let count = 0
/** A page of its own. `sent` is what the app got, `back` is that the user came back to the page. */
async function page({ app = true, frame = false } = {}) {
  const sent = [], shows = []
  globalThis.window = globalThis
  globalThis.top = frame ? {} : globalThis
  globalThis.webkit = app ? { messageHandlers: { blood: { postMessage: text => { sent.push(text) } } } } : undefined
  globalThis.addEventListener = (name, f, how) => { if (name === 'pageshow') { if (how?.capture) shows.unshift(f); else shows.push(f) } }
  delete globalThis.bloodApp
  const { connect } = await import(`../../hosts/web/page/talk.ts?${++count}`)
  return { connect, sent, back: (persisted = true) => { for (const f of [...shows]) f({ persisted }) } }
}
const tells = what => { const w = new Writer(); if (what.is === 'Show') { w.tag(0); w.str(what[0]) } else { w.tag(1); w.u32(what[0]) } return Buffer.from(w.done()).toString('base64') }
const said = text => { const [word, key, all] = text.split(' '); assert.equal(word, 'say'); const r = new Reader(new Uint8Array(Buffer.from(all, 'base64'))), n = r.tag(); const out = n === 0 ? 'Ready' : `${r.str()} ${r.i64()}`; r.done(); return [key, out] }
const picked = (name, times = 1n) => ({ is: 'Picked', name, times })

const tests = {
  async 'it is there before the app hears of it, and says what it wants under its key'() {
    const p = await page(), app = p.connect(KIND, () => {})
    assert.equal(app.here, true)
    const [, kind, key] = /^open (\S+) ([0-9a-f]{32})$/.exec(p.sent[0])
    assert.equal(kind, `dev.blood.talk-trial#${KIND.shape}`); assert.equal(globalThis.bloodApp.key, key)
    assert.equal(app.say({ is: 'Ready' }), 'sent'); assert.equal(app.say(picked('日本', -3n)), 'sent')
    assert.deepEqual(p.sent.slice(1).map(said), [[key, 'Ready'], [key, '日本 -3']])
    const other = await page(); other.connect(KIND, () => {})
    assert.notEqual(globalThis.bloodApp.key, key)
  },
  async 'the first time it says how things are when the caller has what it needs for that'() {
    const p = await page()
    const app = p.connect(KIND, () => {}, () => app.say(picked('now')))
    assert.equal(p.sent.length, 1); await soon()
    assert.equal(said(p.sent[1])[1], 'now 1')
  },
  async 'what the app says comes in its order, after the app was let go, and one that is bad harms no other'() {
    const p = await page(), got = [], errors = []
    p.connect(KIND, what => { got.push(what); if (what[0] === 1) throw new Error('of the page') })
    const wrong = e => errors.push(e.message)
    process.on('uncaughtException', wrong); console.error = (...a) => errors.push(String(a[0]))
    for (const text of [tells({ is: 'Show', 0: 'é' }), tells({ is: 'Count', 0: 1 }), 'AA', tells({ is: 'Count', 0: 1 }).replace(/=*$/, 'AAAA'), '***', tells({ is: 'Count', 0: 2 })]) globalThis.bloodApp.heard(text)
    assert.equal(got.length, 0); await soon()
    process.off('uncaughtException', wrong); console.error = quiet
    assert.deepEqual(got, [{ is: 'Show', 0: 'é' }, { is: 'Count', 0: 1 }, { is: 'Count', 0: 2 }])
    assert.deepEqual([errors.filter(e => e === 'of the page').length, errors.filter(e => e.includes('dev.blood.talk-trial')).length], [1, 3])
  },
  async 'when the user comes back it is another page for the app: open, how things are, and then what was said meanwhile'() {
    const p = await page(), got = []
    let app, n = 0
    // Somebody who listened before.
    addEventListener('pageshow', () => app.say(picked('early')))
    app = p.connect(KIND, what => got.push(what[0]), () => app.say(picked(`opened ${++n}`)))
    await soon()
    const { key, heard } = globalThis.bloodApp
    p.back(false); assert.equal(p.sent.length, 3); await soon(); assert.equal(globalThis.bloodApp.key, key)
    p.sent.length = 0
    heard(tells({ is: 'Count', 0: 7 }))
    p.back(); assert.equal(app.say(picked('late')), 'sent')
    assert.deepEqual(p.sent, []); await soon()
    const next = globalThis.bloodApp.key
    assert.notEqual(next, key); assert.equal(p.sent[0], `open dev.blood.talk-trial#${KIND.shape} ${next}`)
    assert.deepEqual(p.sent.slice(1).map(said), [[next, 'opened 2 1'], [next, 'early 1'], [next, 'late 1']])
    globalThis.bloodApp.heard(tells({ is: 'Count', 0: 8 })); await soon()
    assert.deepEqual(got, [8])
  },
  async 'one that is as long as can be goes, and one byte more does not'() {
    const p = await page(), app = p.connect(KIND, () => {}), rest = 1 + 4 + 8
    assert.equal(app.say(picked('a'.repeat(MOST - rest))), 'sent')
    assert.equal(Buffer.from(p.sent[1].split(' ')[2], 'base64').length, MOST)
    assert.equal(app.say(picked('a'.repeat(MOST - rest + 1))), 'too long'); assert.equal(p.sent.length, 2)
  },
  async 'in a browser and in a frame it says that there is no app, and nothing else happens'() {
    for (const how of [{ app: false }, { frame: true }]) {
      const p = await page(how)
      let opened = 0
      const app = p.connect(KIND, () => {}, () => opened++)
      assert.deepEqual([app.here, app.say({ is: 'Ready' })], [false, 'no app']); p.back(); await soon()
      assert.deepEqual([opened, p.sent.length, globalThis.bloodApp], [0, 0, undefined])
    }
  },
  async 'a page has one line'() { const p = await page(); p.connect(KIND, () => {}); assert.throws(() => p.connect(KIND, () => {}), /already/) },
}
let bad = 0
for (const [name, test] of Object.entries(tests)) { try { await test(); console.log('ok   ' + name) } catch (e) { bad++; console.error = quiet; console.log(`BAD  ${name}\n     ${e.stack}`) } }
process.exit(bad ? 1 : 0)
