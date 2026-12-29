// The pictures that are shown with an address of a site: `cards.html` has all of them below each other, `cards.json` their names. Each becomes FOLDER/cards/NAME.jpg, and the two are gone.
// `scripts/web.py pages` calls it. Arguments: the folder of the site, and one for the profile of the browser.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { open } from './browser.mjs'

const WIDE = 1200, HIGH = 630
const [folder, scratch] = process.argv.slice(2), names = JSON.parse(readFileSync(folder + '/cards.json', 'utf8'))
// Only to be looked at: no app takes it over.
const page = readFileSync(folder + '/cards.html', 'utf8').replace(/<script[^]*?<\/script>/g, '').replace(/<link rel="preload"[^>]*>/g, '').replaceAll(' loading="lazy"', '')
const server = createServer((q, a) => {
  const at = folder + decodeURIComponent(q.url.split('?')[0])
  if (q.url === '/') { a.writeHead(200, { 'Content-Type': 'text/html' }); a.end(page) }
  else if (!at.includes('..') && existsSync(at)) { a.writeHead(200, { 'Content-Type': at.endsWith('.webp') ? 'image/webp' : 'application/octet-stream' }); a.end(readFileSync(at)) }
  else { a.writeHead(404); a.end() }
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
rmSync(folder + '/cards', { recursive: true, force: true })
mkdirSync(folder + '/cards', { recursive: true })
mkdirSync(scratch, { recursive: true })
const b = await open(`http://127.0.0.1:${server.address().port}/`, scratch, { width: WIDE, height: HIGH })
try {
  await b.until(`document.readyState === 'complete' && document.fonts.status === 'loaded' && [...document.images].every(i => i.complete && i.naturalWidth)`, 'the pictures in them')
  let sum = 0
  for (const name of names) {
    // Each comes before all others at the top: far down a long page a picture of what is out of sight stays empty.
    const is = await b.js(`(() => { self.shown?.remove(); self.shown = document.querySelector('[aria-label=' + CSS.escape(${JSON.stringify(name)}) + ']'); if (!shown) return false; shown.style.cssText += ';position:fixed;left:0;top:0;z-index:9'; return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))) })()`)
    if (!is) throw new Error('there is no card ' + name)
    // The page has two dots for each point, and the picture one: letters are smoother so.
    const { data } = await b.tell('Page.captureScreenshot', { format: 'jpeg', quality: 74, clip: { x: 0, y: 0, width: WIDE, height: HIGH, scale: 0.5 } })
    const all = Buffer.from(data, 'base64')
    writeFileSync(`${folder}/cards/${name}.jpg`, all)
    sum += all.length
  }
  console.log(`${names.length} pictures for sharing, ${Math.round(sum / 1024)} KB`)
} finally { await b.close(); server.close() }
for (const name of ['cards.html', 'cards.json']) rmSync(folder + '/' + name)