// How long the Reader takes to keep a list in the files of the browser: 50 stories of which 10 are new, and then to take away what nobody wants any more, beside 500 and 2500 other files.
// By hand, for no test can say how fast a machine is:
//
//   node scripts/web/many_files.mjs .scratch/many        in a Chrome without a window
//   node scripts/web/many_files.mjs .scratch/many serve  says an address, to be opened in any browser of this machine, such as Safari; the numbers are on the page. Ctrl-C ends it
//
// Over 100 ms for "write a list and tidy" is too long, in any browser: then the tidying is to be work of its own.
// It is `store.ts` itself that is asked, in work, in both ways: with `createWritable`, and into the files themselves as for Safari before 26. Not in it: the way from the guest to the work of
// the page and back, about 70 times for a list and the tidying.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import http from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { open, sleep } from './browser.mjs'

const [folder, how] = process.argv.slice(2)
if (!folder || how && how !== 'serve') { console.error('node scripts/web/many_files.mjs FOLDER [serve]'); process.exit(2) }
mkdirSync(folder, { recursive: true })
const work = join(resolve(folder), 'many_files_work.js')
execFileSync('bun', ['build', join(dirname(fileURLToPath(import.meta.url)), 'many_files_work.mjs'), '--target=browser', '--outfile=' + work], { stdio: ['ignore', 'ignore', 'inherit'] })

const PAGE = `<!doctype html><meta charset="utf-8"><title>many files</title><link rel="icon" href="data:,"><pre id="out">It takes a minute or two.</pre><script type="module">
const run = inside => new Promise((done, not) => { const w = new Worker('/work.js', { type: 'module' }); w.onerror = e => not(new Error(e.message)); w.onmessage = e => { w.terminate(); done(e.data) }; w.postMessage({ inside }) })
const lines = [navigator.userAgent]
const show = () => { document.getElementById('out').textContent = lines.join('\\n') }
let bad = false
for (const [name, inside] of [['with createWritable', false], ['into the files themselves', true]]) {
  const got = await run(inside).catch(e => ({ wrong: String(e) }))
  lines.push('', name)
  if (got.none) lines.push('  ' + got.none)
  if (got.wrong) { bad = true; lines.push('  WRONG ' + got.wrong) }
  for (const { others, ...all } of got.all ?? []) {
    lines.push('  beside ' + others + ' other files')
    for (const [what, { middle, longest }] of Object.entries(all)) lines.push('    ' + what.padEnd(24) + String(middle).padStart(6) + ' ms, at most ' + longest + (what === 'write a list and tidy' && middle > 100 ? '   TOO LONG' : ''))
  }
  show()
}
window.over = { bad, text: lines.join('\\n') }
</script>`
const server = http.createServer((ask, answer) => {
  const is = { '/': ['text/html; charset=utf-8', () => PAGE], '/work.js': ['text/javascript; charset=utf-8', () => readFileSync(work)] }[ask.url]
  answer.writeHead(is ? 200 : 404, { 'content-type': is?.[0] ?? 'text/plain', 'cache-control': 'no-store' }).end(is?.[1]())
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
// The files of a browser are only for https and for this name.
const url = `http://localhost:${server.address().port}/`
if (how) console.log(url)
else {
  const b = await open(url, folder)
  try {
    let over
    while (!(over = await b.js('window.over'))) await sleep(500)
    console.log(over.text)
    if (over.bad) process.exitCode = 1
  } finally { await b.close(); server.close() }
}
