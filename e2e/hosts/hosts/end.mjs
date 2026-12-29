// node end.mjs node|bun|D1 APP.wasm WORDS…: how a host starts when an ability was forgotten, and how it ends when it is told to. WORDS run it, with PORT where the port goes.
import { readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { join } from 'node:path'
import { finish, folder_for, free, is, part, rest, run } from './common.mjs'
const [what, wasm, ...words] = process.argv.slice(2)
const folder = folder_for('hosts')
part('how it ends, ' + what)

/** Runs it with this added to its environment, until it answers something or has ended. */
async function start(env, file = wasm) {
  const port = await free(), at = 'http://127.0.0.1:' + port
  const program = run(words.map(w => w === 'PORT' ? String(port) : w === wasm ? file : w), { env: { ...process.env, FILES: join(folder, 'files' + port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  const it = { port, log: '', first: 0, over: null }
  for (const from of [program.stdout, program.stderr]) from.on('data', d => { it.log += d })
  it.ended = new Promise(done => program.on('close', (code, signal) => { it.over = code ?? signal; done(it.over) }))
  it.ask = async (path, method = 'GET') => { try { const r = await fetch(at + path, { method }); return [r.status, await r.text()] } catch { return ['no answer'] } }
  /** Tells it to end, and says how it did and after how many milliseconds. */
  it.end = async signal => { const from = Date.now(); program.kill(signal); const how = await it.ended; return [how, Date.now() - from] }
  it.tell = signal => { program.kill(signal) }
  for (let i = 0; i < 1200 && it.over === null && !it.first; i++) { const [status] = await it.ask('/hello/a'); if (typeof status === 'number') it.first = status; else await rest(50) }
  return it
}
const within = ([how, ms], from, to) => [how, ms >= from && ms <= to ? 'in time' : ms + ' ms']

/** The Wasm without what `verx` wrote into it. */
function bare(data) {
  const parts = [data.subarray(0, 8)]
  for (let at = 8; at < data.length;) {
    let i = at + 1, size = 0
    for (let shift = 0; ; shift += 7) { const b = data[i++]; size += (b & 127) * 2 ** shift; if (b < 128) break }
    if (data[at] !== 0) parts.push(data.subarray(at, i + size))
    at = i + size
  }
  return Buffer.concat(parts)
}

const forgot = { WITHOUT: 'guest_env.Bound' }, old = join(folder, 'old.wasm')
writeFileSync(old, bare(readFileSync(wasm)))
const lacks = await start(forgot)
if (what === 'D1') {
  is('forgot one', [lacks.first, lacks.log.includes('guest_env.Bound')], [500, true])
  lacks.tell('SIGTERM')
  await lacks.ended
} else {
  is('forgot one: it says which, ends, and never listened', [lacks.over, lacks.log.includes('guest_env.Bound'), lacks.first], [1, true, 0])
  const before = await start(forgot, old)
  is('a Wasm that does not say what it needs', [before.first, (await before.ask('/settings'))[0], (await before.ask('/hello/a'))[0]], [200, 500, 200])
  is('told to end with nothing to do', within(await before.end('SIGINT'), 0, 4000), [0, 'in time'])

  // What is in hand is answered, also if it writes only now, who waits for a place is told so at once, and nobody new comes in.
  const keeps = { DB: join(folder, what + '-held.db'), LIMITS: '{"at_once":2,"wait":60000,"drain":30000}' }
  const busy = await start(keeps)
  let over = false
  const held = ['v', 'w'].map(name => busy.ask(`/count/${name}/after/6000`, 'POST'))
  void Promise.race(held).then(() => { over = true })
  await rest(1000)
  const waiting = Promise.all([1, 2, 3].map(() => busy.ask('/hello/a'))).then(r => [r.map(x => x[0]), !over])
  await rest(1000)
  const ended = busy.end('SIGTERM')
  is('who waited', await waiting, [[503, 503, 503], true])
  is('who came later', await busy.ask('/hello/a'), ['no answer'])
  is('what was in hand', await Promise.all(held), [[200, '{"name":"v","n":1}'], [200, '{"name":"w","n":1}']])
  is('and then it ends', within(await ended, 1000, 20000), [0, 'in time'])
  const again = await start(keeps)
  is('what these wrote is there', [await again.ask('/count/v', 'POST'), await again.ask('/count/w', 'POST')], [[200, '{"name":"v","n":2}'], [200, '{"name":"w","n":2}']])
  await again.end('SIGTERM')

  // Two connections that want nothing: one was answered before, the other never said a word. Bun waits for the second as long as for one in hand.
  const idle = await start({ LIMITS: '{"drain":8000}' })
  const open = async said => {
    const s = net.connect(idle.port, '127.0.0.1')
    s.on('error', () => {})
    const closed = new Promise(done => s.on('close', () => done(Date.now())))
    await new Promise(done => s.on('connect', done))
    if (said) { s.write(said); await new Promise(done => s.once('data', done)) }
    s.resume()
    return closed
  }
  const kept = { closed: open('GET /hello/a HTTP/1.1\r\nhost: a\r\n\r\n') }, silent = { closed: open('') }
  await rest(500)
  const told = Date.now(), last = idle.end('SIGTERM')
  is('a connection that was answered', await kept.closed - told < 5000, true)
  is('it does not wait for these', within(await last, 0, what === 'bun' ? 15000 : 6000), [0, 'in time'])
  await silent.closed

  // It does not wait forever. What was in a transaction is as if it had not been, and the rest is there.
  const lasting = { DB: join(folder, what + '.db'), LIMITS: '{"drain":1000}' }
  const late = await start(lasting)
  is('written before', (await late.ask('/count/y', 'POST'))[0], 200)
  const cut = late.ask('/count/z/slow', 'POST')
  await rest(1000)
  is('ends without what takes too long', within(await late.end('SIGTERM'), 900, 10000), [0, 'in time'])
  is('and says so', [late.log.includes('not all was done after 1000 ms'), await cut], [true, ['no answer']])
  const next = await start(lasting)
  is('what is there the next time', [await next.ask('/count/y', 'POST'), await next.ask('/count/z', 'POST')], [[200, '{"name":"y","n":2}'], [200, '{"name":"z","n":1}']])
  await next.end('SIGTERM')

  // Whoever says it twice means it.
  for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]]) {
    const twice = await start({}), never = twice.ask('/rest/8000')
    await rest(1000)
    twice.tell('SIGTERM')
    await rest(500)
    is('told twice, ' + signal, [twice.over, within(await twice.end(signal), 0, 3000)], [null, [code, 'in time']])
    await never
  }
}
finish(' on how it starts and ends')
