// node ask.mjs URL WHAT: the same questions to whichever host answers there: program, exact (Node and Bun), D1 or DO. Its database has to be empty.
import net from 'node:net'
import { finish, is, part, rest as pause } from './common.mjs'
const [at, what] = process.argv.slice(2)
part('the questions, ' + what)
const ask = async (path, o) => { const r = await fetch(at + path, o); return [r.status, r.headers.get('content-type'), await r.text()] }
/** More come than are let in at once, and on a slow machine some wait too long and are sent away, with no word. They come again. A 503 of the app has words, and is not hidden by this.
 * 423 is what this app says when others had the database for five seconds: nothing was done, and it comes again, but not for ever. */
const sure = async (path, o) => { for (let busy = 0;;) { const said = await ask(path, o); if (said[0] === 423 ? ++busy > 5 : said[0] !== 503 || said[2]) return said; await pause(50) } }
const post = body => ({ method: 'POST', body, headers: { 'content-type': 'application/json' } })
const json = 'application/json', text = 'text/plain'

// Longer than some servers leave a connection alone, also one that brought a body. They go on beside the others.
const patient = what === 'exact' ? Promise.all([ask('/rest/12000'), ask('/count/patient/after/19000', post('{}'))].map(r => r.then(r => r[0], e => String(e.cause ?? e)))) : null
is('hello', await ask('/hello/W%C3%B6rld'), [200, text, 'Hello, Wörld'])
is('none yet', await ask('/jots'), [200, json, '[]'])
is('add', await ask('/jots', post('{"text":" one ü \\" "}')), [201, json, '{"id":1,"text":"one ü \\""}'])
is('one', await ask('/jots/1'), [200, json, '{"id":1,"text":"one ü \\""}'])
is('missing', (await ask('/jots/9'))[0], 404)
is('empty', (await ask('/jots', post('{"text":" "}')))[0], 422)
is('not json', (await ask('/jots', post('{')))[0], 422)
is('no number', (await ask('/jots/x'))[0], 404)
is('no such page', (await ask('/nowhere'))[0], 404)
const wrong = await fetch(at + '/jots', { method: 'DELETE' })
is('wrong method', [wrong.status, wrong.headers.get('allow')], [405, 'GET, HEAD, POST'])
const head = await fetch(at + '/jots', { method: 'HEAD' })
is('head', [head.status, await head.text()], [200, ''])
const long = 'x'.repeat(300000)
is('a long one', (await ask('/jots', post(JSON.stringify({ text: long }))))[2], JSON.stringify({ id: 2, text: long }))
const keys = await Promise.all(Array.from({ length: 20 }, () => ask('/key')))
is('keys', [keys.every(k => /^[0-9a-f]{32}$/.test(k[2])), new Set(keys.map(k => k[2])).size], [true, 20])
// Many at once, each waiting three times in the middle. Whose answers are another's?
const words = Array.from({ length: 400 }, (_, i) => 'w' + i + '-' + 'abcdefgh'.repeat(i % 9))
let next = 0, mixed = 0, failed = 0
await Promise.all(Array.from({ length: 40 }, async () => {
  while (next < words.length) {
    const word = words[next++], [status, , said] = await ask('/echo/' + word)
    if (status !== 200) failed++
    else if (said !== JSON.stringify({ word, said: [0, 1, 2].map(i => word + ' ' + i) })) mixed++
  }
}))
is('interleaved: failed, mixed', [failed, mixed], [0, 0])
const texts = Array.from({ length: 100 }, (_, i) => 'n' + i)
const made = await Promise.all(texts.map(async t => JSON.parse((await sure('/jots', post(JSON.stringify({ text: t }))))[2])))
is('added at once', [made.map(m => m.text), new Set(made.map(m => m.id)).size], [texts, 100])
// All or none, in one go. One of these is there already, so the ones before it must not be either.
const many = texts => ask('/jots/many', post(JSON.stringify({ texts })))
const [status, , said] = await many(['p', 'q', 'r'])
is('many', [status, JSON.parse(said).map(j => j.text)], [201, ['p', 'q', 'r']])
is('many, of which one is there', (await many(['s', 't', 'q', 'u']))[0], 409)
is('none of them is', JSON.parse((await ask('/jots'))[2]).filter(j => 'stu'.includes(j.text)), [])
is('none at all', (await many([]))[2], '[]')
is('and one more', (await many(['s']))[0], 201)
// Some of these fail and the others do not, all at once: what is there afterwards is what was answered.
const batches = await Promise.all(Array.from({ length: 20 }, (_, i) => many(['one ' + i, i % 2 ? 'q' : 'two ' + i])))
is('batches side by side', batches.map(r => r[0]), batches.map((_, i) => i % 2 ? 409 : 201))
is('each for itself', JSON.parse((await ask('/jots'))[2]).filter(j => /^(one|two) \d/.test(j.text)).length, 20)
// It has no `returning`, and says how many it changed.
is('changed', (await ask('/tidy/two', post('')))[2], '10')
is('nothing to change', (await ask('/tidy/two', post('')))[2], '0')
// What reads, waits and then writes. 60 at once, on two names.
if (what === 'D1') {
  is('no transaction', (await ask('/count/a', post('')))[0], 501)
  is('it says what to use', /sql\.batch\(\).*together.*Durable Object/.test((await ask('/transactions'))[2]), true)
} else {
  is('transaction', (await ask('/transactions'))[2], '')
  const counted = await Promise.all(Array.from({ length: 60 }, async (_, i) => { const r = await sure('/count/' + 'ab'[i % 2], post('')); return r[0] === 200 ? JSON.parse(r[2]) : r }))
  const numbers = name => counted.filter(c => c.name === name).map(c => c.n).sort((x, y) => x - y)
  const want = Array.from({ length: 30 }, (_, i) => i + 1)
  is('none was lost', [numbers('a'), numbers('b')], [want, want])
  is('thought better of it', (await ask('/count/a/spoilt', post('')))[0], 404)
  if (what !== 'program') is('ended in the middle', (await ask('/count/a/broken', post('')))[0], 500)
  is('nothing is left of these', JSON.parse((await ask('/count/a', post('')))[2]).n, 31)
  // One is rolled back while others write, with a transaction and without: it takes nothing of theirs with it.
  const beside = await Promise.all(Array.from({ length: 45 }, (_, i) => i % 3 === 0 ? sure('/count/e/spoilt', post('')) : i % 3 === 1 ? sure('/count/c', post('')) : sure('/jots', post(JSON.stringify({ text: 'beside ' + i })))))
  is('side by side', beside.map(r => r[0]), beside.map((_, i) => [404, 200, 201][i % 3]))
  is('what was answered is there', [JSON.parse((await ask('/count/c', post('')))[2]).n, JSON.parse((await ask('/jots'))[2]).filter(j => /^beside \d/.test(j.text)).length], [16, 15])
  is('and nothing of the others', JSON.parse((await ask('/count/e', post('')))[2]).n, 1)
  if (what !== 'program') {
    // It is stopped after 3 seconds, and who waited for it goes on.
    const slow = ask('/count/f/slow', post(''))
    await new Promise(done => setTimeout(done, 500))
    is('went on after one that took too long', JSON.parse((await ask('/count/a', post('')))[2]).n, 32)
    is('took too long', (await slow)[0], 504)
    is('nothing is left of it', JSON.parse((await ask('/count/f', post('')))[2]).n, 1)
  }
}
is('a large number', (await ask('/large')).filter((_, i) => i !== 1), what === 'D1' || what === 'DO' ? [503, '{"title":"Service Unavailable","status":503}'] : [200, '9007199254740993'])
const [day, took] = JSON.parse((await ask('/time'))[2])
is('time', [Math.abs(day / 1e6 - Date.now()) < 60000, took >= 19e6 && took < 5e9], [true, true])
is('settings', JSON.parse((await ask('/settings'))[2]), ['hello', 'a secret', 'none'])
is('careless', (await ask('/careless'))[0], 503)
// What may be old and may be gone.
const keep = (name, words, seconds, headers) => ask('/cached/' + name, { method: 'POST', body: JSON.stringify({ text: words, seconds }), headers: { 'content-type': json, ...headers } })
is('cached: what they all do', await ask('/cached'), [200, text, 'all of it'])
is('kept', [(await keep('k', 'one', 60))[0], (await ask('/cached/k'))[2]], [201, 'one'])
is('kept for too short', (await keep('k', 'two', 59))[0], 422)
is('files: what they all do', await ask('/files'), [200, text, 'all of it'])
is('stored once', [(await ask('/files/a', post('{"text":"ü"}')))[0], (await ask('/files/a', post('{"text":"two"}')))[0], (await ask('/files/a'))[2], (await ask('/files/b'))[0]], [201, 409, 'text/plain; charset=utf-8: ü', 404])
// Whoever looks and then writes lets two of these in.
const racing = await Promise.all(Array.from({ length: 8 }, (_, i) => ask('/files/race', post(JSON.stringify({ text: 'of ' + i })))))
is('one of those at once', racing.map(r => r[0]).sort(), [201, 409, 409, 409, 409, 409, 409, 409])
is('and it is what is there', (await ask('/files/race'))[2], 'text/plain; charset=utf-8: of ' + racing.findIndex(r => r[0] === 201))
if (what === 'exact') {
  const at_later = async later => (await ask('/cached/k', { headers: { later } }))[0]
  // Far apart, so that a slow machine changes nothing.
  await keep('k', 'one', 900)
  is('not over yet, and over', [await at_later('600'), await at_later('900')], [200, 404])
  // There is room for three: what would be over first goes, whichever came first.
  for (const [name, seconds] of [['r3', 3000], ['r1', 1000], ['r4', 4000], ['r2', 2000]]) await keep(name, name, seconds, { room: '3' })
  is('no more than there is room for', await Promise.all(['k', 'r1', 'r2', 'r3', 'r4'].map(async n => (await ask('/cached/' + n))[0])), [404, 404, 200, 200, 200])
}
{
  // A route takes 1 MiB, and /files/{name} 8, which it says itself.
  const { hostname, port } = new URL(at), usual = 1 << 20, raised = 8 << 20
  is('as large as it may be', (await ask('/jots', post(' '.repeat(usual))))[0], 422)
  const file = 'x'.repeat(raised - '{"text":""}'.length)
  is('as large as this one may be', [(await ask('/files/large', post(JSON.stringify({ text: file }))))[0], (await ask('/files/large'))[2] === 'text/plain; charset=utf-8: ' + file], [201, true])
  const begun = (path, head, pieces) => new Promise(done => {
    let said = ''
    const s = net.connect(Number(port), hostname, async () => {
      s.write(`POST ${path} HTTP/1.1\r\nhost: ${hostname}:${port}\r\ncontent-type: application/json\r\n${head}\r\n\r\n`)
      // Whoever knows it from the head alone says so now, and closes: what is sent after that could take the answer with it.
      await pause(300)
      for (const piece of pieces) {
        if (said || s.destroyed) return
        if (!s.write(piece)) await Promise.race([new Promise(d => s.once('drain', d)), pause(1000)])
      }
    })
    const over = why => { clearTimeout(late); s.destroy(); done(said.split(' ')[1] ?? why) }
    const late = setTimeout(over, 30000, 'no answer')
    s.on('data', d => { said += d; over() }).on('error', e => over(e.code)).on('close', () => over('closed'))
  })
  const chunks = n => Array(n / 65536 + 1).fill(Buffer.from('10000\r\n' + ' '.repeat(65536) + '\r\n')), chunked = 'transfer-encoding: chunked'
  is('one byte too large', await begun('/jots', 'content-length: ' + (usual + 1), [Buffer.alloc(usual + 1, ' ')]), '413')
  is('too large in pieces', await begun('/jots', chunked, [...chunks(usual), '0\r\n\r\n']), '413')
  // It is said before all of it is there: neither of these ever ends.
  is('says that it is too large for this one', await begun('/files/larger', 'content-length: ' + (raised + 1), []), '413')
  is('is too large for this one', await begun('/files/larger', chunked, chunks(raised)), '413')
  is('and nothing of it was stored', (await ask('/files/larger'))[0], 404)
}
if (what === 'exact' && process.argv[4] === 'bun') {
  // Bun alone cuts who says nothing: in the middle of a body, and after an answer. Until it does, one such client has a place.
  const cut = text => new Promise(done => {
    const from = Date.now(), { hostname, port } = new URL(at), s = net.connect(Number(port), hostname, () => s.write(text)), late = setTimeout(() => s.destroy(), 40000)
    s.on('data', () => {}).on('error', () => {}).on('close', () => { clearTimeout(late); done(Date.now() - from < 35000) })
  })
  is('who stops is cut', await Promise.all([cut('POST /jots HTTP/1.1\r\nhost: a\r\ncontent-type: application/json\r\ncontent-length: 99\r\n\r\n{"te'), cut('GET /hello/a HTTP/1.1\r\nhost: a\r\n\r\n'), cut('GET /rest/12000 HTTP/1.1\r\nhost: a\r\n\r\n')]), [true, true, true])
}
if (what === 'exact') {
  is('answers that take twelve seconds, and nineteen after a body', await patient, [200, 200])
  // As many as are answered at once (LIMITS in trial.ts), for longer than the next one waits, and then for less.
  const rest = async (ms, want) => {
    let over = false, next
    const all = Promise.all(Array.from({ length: 50 }, () => ask('/rest/' + ms))).then(r => { over = true; return r.every(x => x[0] === 200) })
    // Until all 50 are there it is answered at once: then it asks again.
    do { await new Promise(done => setTimeout(done, 100)); next = (await ask('/hello/a'))[0] } while (next !== want && !over)
    return [next, await all]
  }
  is('waited for too long', await rest(8000, 503), [503, true])
  is('waited its turn', await rest(500, 200), [200, true])
}
finish()
