// Opens the pages of a divided site that were written beforehand, and says which of them begin with a part that they did not ask for from the beginning: it is wanted at once then, and the
// page stands still until it is there. `node parts.mjs ADDRESS SCRATCH FOLDER [/page…]`, called by `scripts/web.py pages APP --first`. Without pages: those of the map of the site.
// What to do about one: name it, or one like it, in `FIRST` of scripts/web.py.
import { readFileSync } from 'node:fs'
import { open, sleep } from './browser.mjs'

const [, , url, scratch, folder, ...asked] = process.argv, AT_ONCE = 6
const pages = asked.length ? asked : [...readFileSync(folder + '/sitemap.xml', 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)].map(m => new URL(m[1]).pathname)
const WATCH = `self.stood = []; { const was = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (how, to, later = true) { if (!later) self.stood.push(String(to).replace(/.*\\//, '').replace(/\\?.*/, '')); return was.call(this, how, to, later) } }`
const b = await open('about:blank', scratch, { width: 1200 }), bad = [], left = [...pages]
const one = async t => {
  await t.tell('Page.addScriptToEvaluateOnNewDocument', { source: WATCH })
  for (let at = left.shift(); at !== undefined; at = left.shift()) {
    await t.js('window.left = true')
    await t.tell('Page.navigate', { url: url + at })
    try { await t.until('!window.left && window.ui_web?.page.tree', at) } catch (e) { bad.push(`${at}: ${e.message.slice(0, 200)}`); continue }
    const stood = await t.js('stood')
    if (stood.length) bad.push(`${at} stands still for ${stood.join(', ')}`)
    // Asked for twice: the head names another address than the script.
    const twice = await t.js("(all => all.filter((p, i) => all.indexOf(p) !== i))(performance.getEntriesByType('resource').map(e => e.name).filter(p => /\\.wasm|assets\\.json/.test(p)))")
    if (twice.length) bad.push(`${at} asks twice for ${twice.join(', ')}`)
  }
}
try { await Promise.all([one(b), ...await Promise.all(Array.from({ length: AT_ONCE - 1 }, () => b.tab('about:blank').then(one)))]) } finally { await b.close() }
console.log(bad.length ? 'BAD  ' + bad.sort().join('\nBAD  ') : `ok   ${pages.length} pages begin with all they need`)
process.exit(bad.length ? 1 : 0)
