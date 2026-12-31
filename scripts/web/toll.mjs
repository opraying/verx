// What a press or a letter costs: how often the page and the Wasm of the app and of `web_kit` call each other for it, how many bytes go over, and what is changed in the document. These are the same on every machine,
// however busy it is, so toll.tsv has a limit for each; the milliseconds until something is seen are only told. Arguments: the address of the gallery, a folder for pictures, and what to try of it if not all.
// `SLOW=4`: with a processor that is so many times slower.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { helpers, open, sleep } from './browser.mjs'

const [url, folder, ...only] = process.argv.slice(2)
const limits = new Map(readFileSync(new URL('toll.tsv', import.meta.url), 'utf8').split('\n').filter(l => l && !l.startsWith('#')).map(l => { const [name, ...n] = l.split('\t'); return [name, n.map(Number)] }))
const b = await open(url + 'button', folder, { width: 1440, height: 900 }), { js, press, mouse } = b, { button, key } = helpers(b)
// Changes are counted as a browser tells them, also of an attribute that is set to what it was.
await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: `window.toll = { changes: 0, same: 0, slow: 0, long: 0 }
document.addEventListener('DOMContentLoaded', () => new MutationObserver(all => { for (const m of all) if (m.type === 'attributes' && m.oldValue === m.target.getAttribute(m.attributeName)) toll.same++; else toll.changes += m.type === 'childList' ? m.addedNodes.length + m.removedNodes.length : 1 })
  .observe(document.body, { childList: true, subtree: true, attributes: true, attributeOldValue: true, characterData: true }))
new PerformanceObserver(l => { for (const e of l.getEntries()) toll.slow = Math.max(toll.slow, e.duration) }).observe({ type: 'event', durationThreshold: 16 })
new PerformanceObserver(l => { for (const e of l.getEntries()) toll.long = Math.max(toll.long, e.duration) }).observe({ type: 'longtask' })` })
const COUNT = '({ calls: ui_web.page.did.calls + ui_web.style.did.calls, asks: ui_web.page.did.asks + ui_web.style.did.asks, bytes: ui_web.page.did.bytes + ui_web.style.did.bytes, turns: ui_web.page.turns.length, ...toll })'
// Beside the list of all pages.
const own = what => `[...document.querySelectorAll('${what}')].find(e => e.checkVisibility() && e.getBoundingClientRect().x > 240 && e.getBoundingClientRect().y > 60)`, input = own('#app input, #app textarea')
const at = words => js(`(r => [r.x + r.width / 2, r.y + r.height / 2])((${words}).getBoundingClientRect())`)
const letter = text => key(text, text.toUpperCase().charCodeAt(0), text)
const head = "document.querySelector('#app [role=columnheader] button, #app th button')"
const list = "[...document.querySelectorAll('.scroll')].find(e => e.querySelector(':scope > [aria-posinset]'))", part = list.replace('.find(', '.findLast(')
const wheel = async what => { const [x, y] = await at(what); await mouse('mouseMoved', x, y, { button: 'none' }); for (let i = 0; i < 5; i++) { await b.tell('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 400 }); await sleep(100) } }
/** Each: its name, the page, what comes before that is not counted, and what is. */
const TRIES = [
  ['a menu opens', 'menu', null, () => press(own('#app button'))],
  ['a letter in the search of commands', 'command', async () => { await press(own('#app button')); await sleep(400); await press("document.activeElement") }, () => letter('a')],
  ['a letter in a field', 'input', async () => { await press(input) }, () => letter('a')],
  ['a letter in the editor', 'editor', async () => { await press(input) }, () => letter('a')],
  ['a tab', 'tabs', null, () => press("[...document.querySelectorAll('#app [role=tab][aria-selected=false]')][0]")],
  ['dark', 'button', null, () => press(button('Dark'))],
  ['another page', 'button', null, () => press(button('Slider'))],
  ['a long list scrolls', 'list', () => js(`(${list}).scrollIntoView({ block: 'center' })`), () => wheel(list)],
  ['a list that is a part of its page scrolls', 'list', () => js(`(${part}).scrollIntoView({ block: 'center' })`), () => wheel(part)],
  ['the pointer over a chart', 'charts', null, async () => { const [x, y] = await at("[...document.querySelectorAll('#app svg')].find(e => e.getBoundingClientRect().width > 250)"); for (let i = 0; i < 5; i++) { await mouse('mouseMoved', x + i * 20, y, { button: 'none' }); await sleep(100) } }],
  // The ships further down are read anew every 0.9 seconds, unless they are held: how much of that falls into the count is a matter of time.
  // So is whether the app hears that the page scrolled back up to the table before the press or with it: that is done before, too.
  ['a table is sorted', 'data-table', async () => { await press(button('Pause')); await js(`(${head}).scrollIntoView({ block: 'center', behavior: 'instant' })`) }, () => press(head)],
]
let bad = 0
try {
  if (process.env.SLOW) await b.tell('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) })
  for (const [name, page, before, act] of TRIES) {
    if (only.length && !only.some(o => name.includes(o))) continue
    try {
      await b.tell('Page.navigate', { url: url + page }); await b.until(`location.pathname.endsWith('/${page}') && window.ui_web?.page.whole`); await sleep(700)
      await before?.(); await sleep(500)
      // What goes on by itself would be counted with it. Longer than a second, for that is what a clock takes.
      const turns = () => js('ui_web.page.turns.length')
      for (let n = -1, i = 0; n !== (n = await turns()); i++) { assert(i < 10, 'the page does something while nobody does'); await sleep(1200) }
      const was = await js(`(toll.slow = toll.long = 0, ${COUNT})`)
      await act(); await sleep(800)
      const now = await js(COUNT), d = k => now[k] - was[k], said = [d('calls') + d('asks'), Math.ceil(d('bytes') / 1024), d('changes'), d('same')], most = limits.get(name)
      console.log(`     ${name}: ${d('turns')} turns, ${d('calls')} calls and ${d('asks')} questions, ${(d('bytes') / 1024).toFixed(1)} KB, ${d('changes')} changes and ${d('same')} to the same; seen after ${now.slow || 'less than 16'} ms, longest task ${now.long} ms`)
      if (process.env.SLOW) continue
      assert(most, 'toll.tsv does not say what it may cost')
      for (const [i, what] of ['crossings', 'KB', 'changes', 'changes to the same'].entries()) assert(said[i] <= most[i], `${said[i]} ${what}, and toll.tsv allows ${most[i]}`)
      console.log('ok   ' + name)
    } catch (e) { bad++; console.log(`BAD  ${name}\n     ${e.message}`) }
  }
} finally { await b.close() }
process.exit(bad ? 1 : 0)
