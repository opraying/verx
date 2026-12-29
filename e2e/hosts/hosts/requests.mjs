// node|bun requests.mjs: what `requests` of server/guest/hosts lets out and what it lets in. Whoever it asks is here: `fetch` is led to it, and nothing leaves this machine.
import { createServer } from 'node:http'
import { gzipSync } from 'node:zlib'
import { finish, is, part, rest, until } from './common.mjs'
import { requests } from '../../../server/guest/hosts/requests.ts'
import { Reader, Writer } from '../../../hosts/web/ui/src/bytes.ts'
import { putGuestHttpAsk, takeGuestHttpCame, takeGuestHttpChunk, takeGuestHttpFailure, takeGuestHttpHead } from '../../../hosts/web/ui/src/wire.gen.ts'
part('asking others')
const MOST = 8 << 20, SITE = 'https://news.test'

/** What was asked, and which answers were broken off. */
const heard = [], left = [], open = new Set()
const server = createServer(async (q, s) => {
  heard.push(q)
  open.add(s)
  s.on('close', () => { open.delete(s); if (!s.writableFinished) left.push(q.url) })
  switch (q.url) {
    case '/words': return s.setHeader('set-cookie', ['a=1', 'b=2']).end('words')
    case '/said': { let body = ''; for await (const part of q) body += part; return s.end(`${q.method} ${q.headers['content-type']} ${q.headers['x-mine']} ${body}`) }
    case '/moved': return s.writeHead(302, { location: '/words' }).end('there')
    case '/packed': return s.setHeader('content-encoding', 'gzip').end(gzipSync('packed'))
    case '/most': return s.end(Buffer.alloc(MOST))
    case '/bomb': return s.setHeader('content-encoding', 'gzip').end(gzipSync(Buffer.alloc(MOST + 1)))
    case '/claims': return s.writeHead(200, { 'content-length': 10 * MOST }).end()
    case '/endless': while (!s.destroyed) { s.write(Buffer.alloc(65536)); await rest(1) } return
    case '/drips': while (!s.destroyed) { s.write('.'); await rest(200) } return
    case '/stops': return s.write('some')
    case '/silent': return
    default: s.writeHead(404).end('nothing')
  }
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const real = fetch, went = []
globalThis.fetch = (url, o) => { went.push(String(url)); return real(String(url).replace(/^https:\/\/[^/]*/, 'http://127.0.0.1:' + server.address().port), o) }

/** What the guest does, for one request that is answered. */
function guest(to = [SITE]) {
  const it = requests({ to })
  const op = async (name, put, take, beside = new Uint8Array()) => {
    const w = new Writer()
    put(w)
    const r = new Reader(await it.answers.find(a => a.name === 'guest_http.Requests.' + name).answer(new Reader(w.done()), beside))
    if (r.bool()) return take(r)
    const { why } = takeGuestHttpFailure(r)
    throw why.kind
  }
  const ask = (path, o) => ({ method: 'Get', url: path.startsWith('/') ? SITE + path : path, headers: [], kind: 'Empty', most: BigInt(1 << 30), ...o, timeout: { connect_ms: 0n, headers_ms: 0n, total_ms: 0n, idle_ms: 0n, ...o?.timeout } })
  const me = {
    end: it.end,
    open: (path, o, body) => op('open', w => putGuestHttpAsk(w, ask(path, o)), takeGuestHttpHead, body),
    read: (body, most = 1n << 20n) => op('read', w => { w.u64(body); w.u64(most) }, takeGuestHttpChunk),
    close: body => op('close', w => w.u64(body), () => {}),
    all: (paths, at_once) => op('all', w => { w.many(paths, p => { putGuestHttpAsk(w, ask(p)); w.bytes(new Uint8Array()) }); w.u64(at_once) }, r => r.many(() => takeGuestHttpCame(r))),
    /** Status, headers and words, or how large it is if that is much; or what went wrong. */
    async get(path, o, body) {
      try {
        const h = await me.open(path, o, body), parts = []
        for (let c; !(c = await me.read(h.body)).done;) parts.push(c.data)
        await me.close(h.body)
        const said = Buffer.concat(parts)
        return [h.status, said.length > 999 ? said.length : said.toString()]
      } catch (e) { if (!e.is) throw e; return [e.is, e.phase ?? e.max].filter(x => x !== undefined) }
    },
  }
  return me
}
const bytes = text => new TextEncoder().encode(text)

const g = guest()
is('an answer', await g.get('/words'), [200, 'words'])
is('none', await g.get('/nowhere'), [404, 'nothing'])
is('what is sent', await g.get('/said', { method: 'Post', kind: 'Json', headers: [{ name: 'X-Mine', value: bytes('yes') }] }, bytes('{}')), [200, 'POST application/json yes {}'])
is('nothing that the app did not say', ['cookie', 'authorization'].filter(n => heard.some(q => n in q.headers)), [])
const { headers, body } = await g.open('/words')
is('both cookies of an answer', headers.filter(h => h.name === 'set-cookie').map(h => Buffer.from(h.value).toString()), ['a=1', 'b=2'])
is('piece by piece', [Buffer.from((await g.read(body, 3n)).data).toString(), Buffer.from((await g.read(body, 3n)).data).toString(), (await g.read(body)).done], ['wor', 'ds', true])
await g.close(body)
is('a closed one', await g.read(body).catch(e => e.is), 'BodyRead')

// Where it may go.
const before = went.length
is('not by http', await g.get('http://news.test/words'), ['Insecure'])
for (const url of ['https://other.test/words', 'https://a.news.test/words', 'https://news.test.other.test/words', 'https://news.test:8443/words', 'https://news.test@other.test/words', 'https://me:word@news.test/words', 'nonsense']) is('not to ' + url, await g.get(url), ['InvalidUrl'])
is('not to another host behind the same address', await g.get('/words', { headers: [{ name: 'Host', value: bytes('other.test') }] }), ['Transport'])
is('nowhere without a name', await guest([]).get('/words'), ['InvalidUrl'])
is('and none of these went out', went.length, before)
for (const o of ['http://news.test', 'https://news.test/', 'https://*.test', '*', 'news.test']) { let no = ''; try { requests({ to: [o] }) } catch (e) { no = e.message } is('is no origin: ' + o, no.includes(o), true) }
heard.length = 0
is('a way to elsewhere is an answer', await g.get('/moved'), [302, 'there'])
is('and is not taken', heard.map(q => q.url), ['/moved'])

// How large.
is('packed', await g.get('/packed'), [200, 'packed'])
is('as large as it may be', await g.get('/most'), [200, MOST])
is('too large, unpacked', await g.get('/bomb'), ['BodyTooLarge', MOST])
is('too large, without an end', await g.get('/endless'), ['BodyTooLarge', MOST])
is('the app wants less', await g.get('/words', { most: 4n }), ['BodyTooLarge', 4])
is('what an answer says of its size counts for nothing', await g.get('/claims', { method: 'Head' }), [200, ''])

// How long.
const took = async f => { const from = Date.now(), said = await f(), ms = Date.now() - from; return [said, ms > 7900 && ms < 30000 ? 'about 8 seconds' : ms] }
is('it takes too long, whatever the app says', await Promise.all([took(() => g.get('/drips')), took(() => g.get('/silent', { timeout: { total_ms: 60_000n } }))]), [[['Timeout', 'Total'], 'about 8 seconds'], [['Timeout', 'Total'], 'about 8 seconds']])
is('the app waits for less', [await g.get('/silent', { timeout: { connect_ms: 100n, headers_ms: 200n } }), await g.get('/stops', { timeout: { idle_ms: 300n } }), await g.get('/drips', { timeout: { total_ms: 900n } })], [['Timeout', 'Header'], ['Timeout', 'Idle'], ['Timeout', 'Total']])

// Several at once, and in their order.
const some = await g.all(['/words', 'http://news.test/', '/moved', '/bomb', '/packed'], 2n)
is('several', some.map(c => c.is === 'Whole' ? [c[0].status, Buffer.from(c[0].body).toString()] : c[0].why.kind.is), [[200, 'words'], 'Insecure', [302, 'there'], 'BodyTooLarge', [200, 'packed']])

// What nobody read to its end is broken off when the request is over.
await until(() => !open.size)
left.length = 0
await g.open('/drips')
await g.open('/endless')
await rest(300)
is('still open', left, [])
g.end()
await until(() => left.length === 2)
is('broken off', left.sort(), ['/drips', '/endless'])
server.close()
server.closeAllConnections()
finish(' on asking others')
