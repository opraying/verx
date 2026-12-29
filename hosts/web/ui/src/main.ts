// The entry of a page: `<script type="module" src="/ui_web.js" data-app="app.wasm">` and an element `#app`. All of the app lies beside this script, and
// the addresses of its pages begin there. With `data-from` that folder is another one, and this script lies in it by what is in it: marks.ts.
import { again, type Early } from './early.ts'
import { page as own } from './ground.ts'
import { browser } from './history.ts'
import { before, languagesOf } from './languages.ts'
import { marksOf } from './marks.ts'
import { ended } from './page.ts'
import { start } from './start.ts'

const said = document.querySelector<HTMLScriptElement>('script[data-app]')?.dataset, files = said?.from === undefined ? new URL('.', import.meta.url) : new URL(said.from, location.origin), app = said?.app ?? 'app.wasm'
const languages = { ...languagesOf(document.documentElement), base: files.pathname.slice(0, -1) }, base = before(languages, languages.now).slice(1)
/** The browser may still be reading the page of a server while all else is there: what is half read cannot be taken over. A long page goes on after the app, with what comes late. */
const read = new Promise<void>(done => {
  const there = () => document.readyState !== 'loading' || document.getElementById('whole') !== null
  if (there()) return done()
  const look = () => { if (there()) { seen.disconnect(); document.removeEventListener('readystatechange', look); done() } }, seen = new MutationObserver(look)
  seen.observe(document.documentElement, { childList: true, subtree: true })
  document.addEventListener('readystatechange', look)
})
const { page, style } = await start(() => read.then(() => own(document.getElementById('app')!)), files, app, browser(languages), base ? `${files.pathname}${base}/` : files.pathname, marksOf(said?.marks, said?.from !== undefined), languages).catch(e => { ended(e instanceof Error ? e.message : String(e), document.body); throw e })
// A part of the app may be missing still, if a request failed: the page stays as the server wrote it until it is there.
void page.styled.then(() => document.querySelector('style[data-server]')?.remove())
// For tests and for the console.
Object.assign(window, { ui_web: { page, style } })
await page.drawn
again((window as { ui_early?: Early }).ui_early)
if (page.dom.differs.length) console.warn(`the server wrote ${page.dom.differs.length} things otherwise`, page.dom.differs.slice(0, 20))
