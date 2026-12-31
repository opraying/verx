// Opens every page that was written beforehand, and tells what the browser had to change as it took it over: `scripts/web.py test`.
// Arguments: the address, a folder for pictures, and the pages.
import { helpers, open, sleep } from './browser.mjs'

const [url, folder, ...pages] = process.argv.slice(2)
const b = await open('about:blank', folder)
let bad = 0
for (let n = 0, again = false; n < pages.length; n++) {
  const id = pages[n]
  await b.tell('Page.navigate', { url: url + id })
  try { await b.until("location.pathname === " + JSON.stringify('/' + id) + " && (window.ui_web?.page.tree || document.getElementById('ended'))", id) } catch (e) { bad++; console.log(`BAD  ${id}: ${e.message}`); continue }
  const said = await b.js("({ differs: window.ui_web?.page.dom.differs ?? [document.getElementById('ended')?.textContent], own: !document.querySelector('style[data-server]'), why: window.ui_web?.page.scouts?.why ?? 'nobody was asked' })")
  // Ours say the same, and the browser is not to go through all of the page for that.
  // What the page names beforehand is what the script asks for, or the browser would load it twice.
  const files = await b.js("performance.getEntriesByType('resource').map(e => new URL(e.name).pathname).filter(p => /\\/(app|web_kit)\\.wasm$|ui_web\\.js$/.test(p))")
  const odd = files.length !== 3 || files.some(p => !/^\/f\/[0-9a-f]{16}\//.test(p))
  // It began on another thread: scout.ts.
  // Where something does not come the first time the page is right to do it itself, and one try can be such a time. Two are not.
  // Nor does a browser that is short of memory always keep what it loaded beforehand.
  if ((said.why || odd) && !again) { console.log(`     ${id} once more: ${said.why || files.join(' ')}`); again = true; n--; continue }
  again = false
  if (odd) said.differs.push('its files: ' + files.join(' '))
  if (said.why) said.differs.push('the page did it itself: ' + said.why)
  if (said.differs.length || said.own) { bad++; console.log(`BAD  ${id}: ${said.differs.length}`); for (const d of said.differs.slice(0, 4)) console.log('     ' + d.slice(0, 300)) }
}
const wrong = bad
// What is done before the app is there is not lost.
const { button } = helpers(b)
const first = async (name, source, then) => {
  const { identifier } = await b.tell('Page.addScriptToEvaluateOnNewDocument', { source })
  await b.tell('Page.navigate', { url: url + 'button' })
  try { await then(); console.log('ok   ' + name) } catch (e) { bad++; console.log(`BAD  ${name}\n     ${e.message}`) }
  await b.tell('Page.removeScriptToEvaluateOnNewDocument', { identifier })
}
await first('an app whose file does not come at once begins all the same', 'const get = fetch; let n = 0; window.fetch = (...a) => ++n < 3 ? Promise.reject(new TypeError("no")) : get(...a)', () => b.until('window.ui_web'))
await first('one whose file never comes says so', 'window.fetch = () => Promise.reject(new TypeError("no"))', () => b.until("document.getElementById('ended')?.textContent.includes('could not be loaded')"))
await first('where there is no memory at first it begins all the same', '{ const was = WebAssembly.instantiate; let n = 0; WebAssembly.instantiate = (...a) => ++n < 4 ? Promise.reject(new RangeError("no memory")) : was(...a) }', () => b.until('window.ui_web?.page.tree'))
const FAILS = most => `{ const Was = Worker; let n = 0; self.Worker = function (url, how) { return new Was(++n <= ${most} ? '/nothing.js' : url, how) } }`
await first('threads whose script does not come at once are there all the same', FAILS(3), () => b.until("window.ui_web?.page.whole && !document.getElementById('told')"))
await first('where they never come the page loads its parts itself, and says that work does not go on', FAILS(1000), () => b.until("window.ui_web?.page.whole && document.getElementById('told')?.textContent.includes('Load the page again')"))
// It says that it needs one thing, `a` with the number 7, which no page has.
await first('one that was built for another version of the page says so', "WebAssembly.Module.customSections = (_, name) => name === 'blood.needs' ? [new Uint8Array([1, 0, 0, 0, 1, 0, 0, 0, 97, 7, 0, 0, 0, 0, 0, 0, 0]).buffer] : []", () => b.until("document.getElementById('ended')?.textContent.includes('this page cannot do a, or only another version of it') && document.getElementById('ended').checkVisibility()"))
await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: 'const get = fetch; let go; const wait = new Promise(done => { go = done }); window.fetch = (...a) => wait.then(() => get(...a)); window.let_go = () => go()' })
await b.tell('Page.navigate', { url: url + 'button' })
await b.until("document.querySelector('#app input') && !window.ui_web")
await b.press(button('Dark'))
await b.press("document.querySelector('#app input')")
for (const text of ['sli', 'der']) await b.tell('Input.insertText', { text })
await b.js('let_go()')
await b.until('window.ui_web'); await sleep(300)
const early = await b.js("({ dark: document.documentElement.classList.contains('dark'), typed: document.querySelector('#app input').value, focus: document.activeElement.localName, rows: [...document.querySelectorAll('#app button')].filter(e => e.getBoundingClientRect().right < 230 && e.getBoundingClientRect().width > 150).map(e => e.textContent) })")
const found = early.rows.includes('Slider') && early.rows.length < 10
delete early.rows
const kept = JSON.stringify(early) === JSON.stringify({ dark: true, typed: 'slider', focus: 'input' }) && found
console.log(`${kept ? 'ok  ' : 'BAD '} what is pressed and typed before the app is there is not lost${kept ? '' : '\n     ' + JSON.stringify(early)}`)
if (!kept) bad++
await b.close()
console.log(`${wrong ? 'BAD ' : 'ok  '} ${pages.length - wrong} of ${pages.length} pages are in the browser what the server wrote`)
process.exit(bad ? 1 : 0)
