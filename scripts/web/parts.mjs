// Opens the pages of a divided site that were written beforehand, and says which of them begin with a part that they did not ask for from the beginning: it is wanted at once then, and the
// page waits until it is there. `node parts.mjs ADDRESS SCRATCH FOLDER [/page…]`, called by `scripts/web.py pages APP --first`. Without pages: those of the map of the site.
// What a page has no looks for beforehand (`hosts/web/ui/src/beforehand.ts`) is no mistake, it only waits for `web_kit`: of files where more than a twentieth is missing it says so.
// What to do about one: name it, or one like it, in `FIRST` of scripts/web.py.
import { readFileSync } from 'node:fs'
import { open, sleep } from './browser.mjs'

const [, , url, scratch, folder, ...asked] = process.argv, AT_ONCE = 6
const pages = asked.length ? asked : [...readFileSync(folder + '/sitemap.xml', 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)].map(m => new URL(m[1]).pathname)
// Until it is taken over the thread that begins with the page says what it lacks, and from there on the page itself stands still for it.
const WATCH = `self.stood = []; { const Was = Worker; self.Worker = function (...a) { const w = new Was(...a); w.addEventListener('message', e => { if (e.data?.wants !== undefined && !self.ui_web) self.stood.push((e.data.kit ? 'web_kit.' : 'app.') + e.data.wants + '.wasm') }); return w } }; { const was = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (how, to, later = true) { if (!later) self.stood.push(String(to).replace(/.*\\//, '').replace(/\\?.*/, '')); return was.call(this, how, to, later) } }`
const b = await open('about:blank', scratch, { width: 1200 }), left = pages.map(at => [at, 0])
const files = JSON.parse(readFileSync(folder + '/parts.json', 'utf8'))['app.wasm'] ?? [], lacking = new Map()
let bad = []
const one = async t => {
  await t.tell('Page.addScriptToEvaluateOnNewDocument', { source: WATCH })
  for (let next = left.shift(); next; next = left.shift()) {
    // On a busy machine a browser may give up a request and make it again: so one that is bad has to be so twice.
    const [at, tried] = next, wrong = []
    // No heading has such a name: what has one is found in `window` by it.
    await t.js("window['was here'] = true")
    await t.tell('Page.navigate', { url: url + at })
    try { await t.until("!window['was here'] && window.ui_web?.page.tree", at) } catch (e) { wrong.push(`${at}: ${e.message.slice(0, 200)}`) }
    const stood = await t.js('stood'), { lacks, of } = await t.js('ui_web.style.began'), own = await t.js("performance.getEntriesByType('resource').map(e => /app\\.(\\d+)\\.wasm/.exec(e.name)?.[1]).find(Boolean)")
    if (of && !wrong.length) { const name = files[own]?.pages.slice(0, 2).join(',') || 'no file of its own', had = lacking.get(name) ?? { pages: 0, waits: [], lacks: 0, of: 0 }; had.pages++; had.lacks += lacks; had.of += of; if (lacks) had.waits.push(`${at} ${lacks}`); lacking.set(name, had) }
    if (stood.length) wrong.push(`${at} waits for ${stood.join(', ')}`)
    // Asked for twice: the head names another address than the script.
    const twice = await t.js("(all => all.filter((p, i) => all.indexOf(p) !== i))(performance.getEntriesByType('resource').map(e => e.name).filter(p => /\\.wasm|assets\\.json/.test(p)))")
    if (twice.length) wrong.push(`${at} asks twice for ${twice.join(', ')}`)
    if (wrong.length && !tried) left.push([at, 1]); else bad.push(...wrong)
  }
}
try { await Promise.all([one(b), ...await Promise.all(Array.from({ length: AT_ONCE - 1 }, () => b.tab('about:blank').then(one)))]) } finally { await b.close() }
for (const [name, { pages, waits, lacks, of }] of lacking) if (process.env.ALL || lacks / of > 0.05) console.log(`     ${name}: ${(lacks / of * 100).toFixed(1)} % of the looks are missing beforehand, on ${waits.length} of ${pages} pages: ${waits.slice(0, 6).join(', ')}`)
console.log(bad.length ? 'BAD  ' + bad.sort().join('\nBAD  ') : `ok   ${pages.length} pages begin with all they need`)
process.exit(bad.length ? 1 : 0)
