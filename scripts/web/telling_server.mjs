// The server that `telling.mjs` and `telling_plain` follow: numbers one after the other, over lines that break.
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'

const TYPES = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm', json: 'application/json' }
/** How many events `/feed` has. */
export const ALL = 300
/** With the files of `folder` besides. `open`: how many lines are open now; `asked`: with which number each came to `/feed`; `quiet`: to `/quiet`, which says one thing and no more. */
export async function serve(folder = null) {
  const now = { open: 0, asked: [], quiet: [], steady: [], bad: 0, words: 0, sent: 0, stuck: 0 }
  const server = createServer((q, a) => {
    const url = new URL(q.url, 'http://x'), from = Number(q.headers['last-event-id'] ?? 0)
    // The page is at another site for a browser, and node does not ask.
    const events = () => { now.open++; a.on('close', () => { now.open-- }); a.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); a.flushHeaders() }
    if (url.pathname === '/feed') {
      now.asked.push(from)
      if (from >= ALL) { a.writeHead(204); return a.end() }
      events()
      a.write('retry: 10\n\n')
      // Forty, and then it breaks: every other time in the middle of an event.
      const to = Math.min(ALL, from + 40)
      for (let n = from + 1; n <= to; n++) a.write(`id: ${n}\ndata: ${n}\n\n`)
      if (now.asked.length % 2) a.write(`id: ${to + 1}\ndata: ${to}`)
      setTimeout(() => a.destroy(), 5)
    } else if (url.pathname === '/stuck') {
      // The same mistake each time, `after` so many milliseconds.
      now.stuck++
      events()
      a.write('data: 1\n\n')
      setTimeout(() => a.destroy(), Number(url.searchParams.get('after') ?? 1))
    } else if (url.pathname === '/words') {
      now.words++
      events()
      // As an AI answers: a few letters at a time.
      const all = Number(url.searchParams.get('n')), ms = Number(url.searchParams.get('ms')), pad = `:${' '.repeat(Number(url.searchParams.get('pad') ?? 0))}\n`
      let n = 0
      const timer = setInterval(() => { if (n === all) { clearInterval(timer); a.end(); return } now.sent = ++n; a.write(`${pad}data: ${n}\n\n`) }, ms)
      a.on('close', () => clearInterval(timer))
    } else if (url.pathname === '/quiet') { now.quiet.push(from); events(); if (!from) a.write('id: 1\ndata: 1\n\n') }
    else if (url.pathname === '/away') { a.writeHead(302, { location: url.searchParams.get('to') }); a.end() }
    else if (url.pathname === '/steady') {
      const all = Number(url.searchParams.get('n')), ms = Number(url.searchParams.get('ms'))
      now.steady.push(from)
      if (from >= all) { a.writeHead(204); return a.end() }
      events()
      let n = from
      const timer = setInterval(() => { if (n === all) { clearInterval(timer); a.end(); return } now.sent = ++n; a.write(`id: ${n}\ndata: ${n}\n\n`) }, ms)
      a.on('close', () => clearInterval(timer))
    } else if (url.pathname === '/bad') {
      // The app has a mistake at this number, and what comes after it is for nobody.
      now.bad++
      events()
      a.write('data: 1\n\ndata: 66666666\n\n')
      const timer = setInterval(() => a.write('data: 2\n\n'), 20)
      a.on('close', () => clearInterval(timer))
    } else if (url.pathname === '/empty') { a.writeHead(200, { 'content-type': 'text/html' }); a.end('<title>Elsewhere</title><link rel="icon" href="data:,">Elsewhere') }
    else {
      const path = folder + (url.pathname === '/' ? '/index.html' : url.pathname)
      if (!folder || url.pathname.includes('..') || !existsSync(path)) { a.writeHead(404); return a.end() }
      a.writeHead(200, { 'content-type': TYPES[path.split('.').pop()] ?? 'application/octet-stream' })
      a.end(readFileSync(path))
    }
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  return { now, port: server.address().port, end: () => { server.closeAllConnections(); server.close() } }
}
