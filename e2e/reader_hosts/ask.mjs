// node ask.mjs NATIVE APP.wasm [WORKER.js]: the same questions to the server of the Reader as a program, in Node, in Bun and, with the last, in workerd. All must answer the same words.
// Hacker News is here: nothing leaves this machine.
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { finish, folder_for, free, is, part, rest, run, until, wrongs } from '../hosts/hosts/common.mjs'
const [native, wasm, worker] = process.argv.slice(2), here = dirname(fileURLToPath(import.meta.url)), entry = join(here, '../../apps/reader/cmd/worker')
const top = folder_for('reader')
const HOSTS = {
  program: [native],
  node: ['node', '--import', here + '/lead.mjs', entry + '/node.ts', wasm],
  bun: ['bun', '--preload', here + '/lead.mjs', entry + '/bun.ts', wasm],
  ...worker && { workerd: ['node', here + '/workerd.mjs', worker, wasm] },
}

/** Hacker News. `title` is what it says next, `heard` what it was asked, and `held` what the newest wait for. */
async function news() {
  const it = { title: 'one', heard: [], left: [], held: null }
  const hit = (id, title) => ({ objectID: String(id), title, author: 'ann', points: 3, num_comments: 2, created_at_i: 1700000000, url: 'https://example.com/' + id, story_text: null })
  const item = (id, text, children = []) => ({ id, author: 'bo', created_at_i: 1700000001, text, title: null, url: null, points: null, children })
  const server = createServer(async (q, s) => {
    const url = new URL(q.url, 'http://a'), p = url.searchParams, tags = p.get('tags')
    it.heard.push({ path: url.pathname, tags, query: p.get('query'), headers: q.headers })
    s.on('close', () => { if (!s.writableFinished) it.left.push(url.pathname) })
    const say = x => s.setHeader('content-type', 'application/json').end(JSON.stringify(x))
    switch (url.pathname.replace('/api/v1/', '')) {
      case 'search': return say({ hits: [hit(1, tags === 'story' ? 'found ' + p.get('query') : it.title + ' &amp; é')] })
      case 'search_by_date': await it.held; return say({ hits: [hit(2, tags)] })
      case 'items/1': return say({ ...item(1, null, [item(2, '<p>a &lt; b', [item(3, '日本')])]), title: 'a story' })
      case 'items/2': return s.writeHead(302, { location: '/api/v1/items/1' }).end()
      case 'items/3': return
      case 'items/4': while (!s.destroyed) { s.write(' '.repeat(65536)); await rest(1) } return
      case 'items/5': return s.end('{"id":')
      default: s.writeHead(404).end('{}')
    }
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  it.at = 'http://127.0.0.1:' + server.address().port
  it.times = (path, tags) => it.heard.filter(h => h.path === '/api/v1/' + path && (!tags || h.tags === tags)).length
  it.end = () => new Promise(done => { server.close(done); server.closeAllConnections() })
  return it
}

/** Runs one until it answers or has ended. */
async function start(words, env) {
  const port = String(await free()), program = run(words, { cwd: top, env: { ...process.env, READER_PORT: port, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }), it = { port, log: '', over: null }
  for (const from of [program.stdout, program.stderr]) from.on('data', d => { it.log += d })
  const ended = new Promise(done => program.on('close', (code, signal) => { it.over = code ?? signal; done(it.over) }))
  /** Status, kind and words, with T for the time at which it was heard, and that time. */
  it.ask = async path => {
    const r = await fetch('http://127.0.0.1:' + port + path, { headers: { cookie: 'who=me', authorization: 'Bearer mine' } })
    let at = null
    const words = (await r.text()).replace(/"at":(\d+),"old"/, (_, n) => { at = Number(n); return '"at":"T","old"' })
    return { said: [r.status, r.headers.get('content-type'), words], at }
  }
  it.end = () => { program.kill('SIGTERM'); return ended }
  // This one is answered without asking anybody.
  for (let i = 0; i < 1200 && it.over === null; i++) { try { await it.ask('/lists?name=none'); return it } catch { await rest(50) } }
  return it
}
/** What was said, or nothing if that is no JSON: then the check says so and goes on. */
const read = ({ said }) => { try { return JSON.parse(said[2]) } catch { return {} } }
const titles = a => read(a).stories?.map(s => s.title), old = a => read(a).old

/** What each of them said to the same questions. */
const said = {}
async function whole(name) {
  part(name)
  const before_ = wrongs(), hn = await news(), env = { FAKE: hn.at, READER_DB: join(top, name) }, mine = said[name] = {}, is_ = (what, got, want) => is(name + ': ' + what, got, want)
  const one = await start(HOSTS[name], env)
  is_('it runs', one.over, null)
  if (one.over !== null) { console.log(one.log); return hn.end() }
  const ask = async (key, path, of = one) => { const a = await of.ask(path); mine[key] = a.said; return a }

  const first = await ask('top', '/lists?name=top'), again = await ask('top again', '/lists?name=top')
  is_('a list', [first.said[0], titles(first), old(first), Math.abs(first.at - Date.now() / 1000) < 60], [200, ['one & é'], false, true])
  is_('asked twice, it asks once', [again, hn.times('search', 'front_page')], [first, 1])
  const words = 'a&b=/../?#é +"'
  is_('words are looked for as they are', [titles(await ask('found', '/lists?name=' + encodeURIComponent('find:' + words))), hn.heard.at(-1)?.query], [['found ' + words], words])
  const { thread } = read(await ask('thread', '/threads/1'))
  is_('a thread', thread?.comments.map(c => [c.depth, c.words.trim()]), [[0, 'a < b'], [1, '日本']])
  is_('nothing of who asks is passed on', hn.heard.filter(h => 'cookie' in h.headers || 'authorization' in h.headers), [])

  // As many as ask at the same time. Only the program makes one of them.
  const times = name === 'program' ? 1 : 4
  let go
  hn.held = new Promise(done => { go = done })
  const asked = Promise.all([1, 2, 3, 4].map(() => one.ask('/lists?name=ask')))
  await until(() => hn.times('search_by_date', 'ask_hn') >= times, 6000)
  go()
  const many = await asked
  mine.many = many.map(a => a.said)
  is_('the same at the same time', [many.map(a => a.said[0]), hn.times('search_by_date', 'ask_hn')], [[200, 200, 200, 200], times])

  // What goes wrong.
  const from = Date.now(), slow = ask('slow', '/threads/3').then(a => [a.said[0], Date.now() - from]), before = hn.times('items/1')
  for (const [key, path, status] of [['no list', '/lists?name=none', 404], ['no words', '/lists?name=find:', 400], ['no number', '/threads/x', null], ['none there', '/threads/9', 404], ['moved', '/threads/2', 502], ['endless', '/threads/4', 502], ['broken', '/threads/5', 502]]) {
    const a = await ask(key, path)
    if (status) is_(key, a.said[0], status)
  }
  is_('where an answer points to is not asked', hn.times('items/1'), before)
  const [status, ms] = await slow
  is_('too slow', [status, ms > 7900 && ms < 30000 ? 'about 8 seconds' : ms], [504, 'about 8 seconds'])
  await until(() => new Set(hn.left).size === 2, 10000)
  is_('what is too large or too slow is broken off', [...new Set(hn.left)].sort(), ['/api/v1/items/3', '/api/v1/items/4'])
  is_('told to end', await one.end(), 0)

  // The next one has what this one heard, for as long as it is told to.
  const two = await start(HOSTS[name], { ...env, READER_LIST_SECONDS: '1' })
  is_('it runs again', two.over, null)
  hn.title = 'two'
  await rest(1200)
  const newer = await ask('after a second', '/lists?name=top', two)
  is_('after a second it asks again', [titles(newer), old(newer), hn.times('search', 'front_page')], [['two & é'], false, 2])
  await hn.end()
  await rest(1200)
  const kept = await ask('nobody there', '/lists?name=top', two)
  is_('when nobody answers it says what it heard, and that it is old', [titles(kept), old(kept), kept.at], [['two & é'], true, newer.at])
  is_('and what it never heard it does not have', (await ask('nothing', '/lists?name=new', two)).said[0], 502)
  await two.end()
  if (wrongs() > before_) console.log(name + ' wrote:\n' + one.log + two.log)
}

for (const name of Object.keys(HOSTS)) await whole(name)
for (const name of Object.keys(HOSTS).slice(1)) for (const key of Object.keys(said.program)) is(`${name} says what the program says: ${key}`, said[name][key], said.program[key])

part('how they begin')
for (const js of ['node', 'bun']) {
  const refuses = async (what, words, env, why) => { const it = await start(words, env); is(`${js} does not begin with ${what}`, [it.over, it.log.includes(why)], [1, true]) }
  await refuses('a wrong list', [js, here + '/wrong.mjs', js, wasm, String(await free())], {}, 'https://*.algolia.com')
  await refuses('seconds that are none', HOSTS[js], { READER_LIST_SECONDS: 'soon' }, 'READER_LIST_SECONDS')
  for (const READER_PORT of ['http', '0', '65536', '']) await refuses(`the port "${READER_PORT}"`, HOSTS[js], { READER_PORT }, 'READER_PORT')
  const it = await start(HOSTS[js], {})
  is(js + ' says that it keeps nothing', [it.over, it.log.includes('READER_DB')], [null, true])
  await it.end()
}
finish()
