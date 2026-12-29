// node files.mjs NATIVE APP.wasm: one folder, and the program of Blood, Node and Bun after each other. Each reads what the others wrote, and while one has it, all others are refused.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ends_too, finish, folder_for, free, is, part, rest, run as begin } from './common.mjs'
const [native, wasm] = process.argv.slice(2), here = dirname(fileURLToPath(import.meta.url))
const top = folder_for('files'), dir = join(top, 'files')
part('one folder for all')
const HOSTS = { program: () => [native], node: port => ['node', here + '/node.ts', wasm, port], bun: port => ['bun', here + '/bun.ts', wasm, port] }

function run(words, env = {}) {
  const program = begin(words, { cwd: top, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }), it = { program, log: '', over: null }
  for (const from of [program.stdout, program.stderr]) from.on('data', d => { it.log += d })
  it.ended = new Promise(done => program.on('close', (code, signal) => { it.over = code ?? signal; done(it.over) }))
  return it
}
/** Until it answers or has ended. */
async function start(host) {
  const port = String(await free()), it = run(HOSTS[host](port), { PORT: port, FILES: dir })
  it.ask = async (path, text) => { try { const r = await fetch('http://127.0.0.1:' + port + path, text === undefined ? {} : { method: 'POST', body: JSON.stringify({ text }), headers: { 'content-type': 'application/json' } }); return [r.status, await r.text()] } catch { return ['no answer'] } }
  for (let i = 0; i < 1200 && it.over === null; i++) { if ((await it.ask('/hello/a'))[0] === 200) return it; await rest(50) }
  return it
}
const KIND = 'text/plain; charset=utf-8: '
const wrote = []
// The last one reads what those of JavaScript wrote. Each begins at once after the one before was killed.
for (const [i, host] of ['program', 'node', 'bun', 'program', 'bun', 'node'].entries()) {
  const has = await start(host)
  is(host + ' has it', has.over, null)
  for (const name of wrote) is(host + ' reads ' + name, await has.ask('/files/' + name), [200, KIND + 'ü of ' + name])
  if (wrote.length) is(host + ' knows what is there', (await has.ask('/files/' + wrote[0], 'x'))[0], 409)
  const mine = host + i
  is(host + ' writes', (await has.ask('/files/' + mine, 'ü of ' + mine))[0], 201)
  wrote.push(mine)
  if (i < 3) for (const other of await Promise.all(Object.keys(HOSTS).map(async o => [o, await start(o)]))) is(`${other[0]} while ${host} has it`, [other[1].over, other[1].log.includes('in use by another program')], [1, true])
  has.program.kill('SIGKILL')
  await has.ended
}

// What one has started lives on after it, and does not keep the folder.
for (const js of ['node', 'bun']) {
  const holds = run([js, here + '/hold.ts', dir])
  for (let i = 0; i < 600 && holds.over === null && !/has it \d+\n/.test(holds.log); i++) await rest(50)
  const child = Number(/has it (\d+)/.exec(holds.log)?.[1])
  const end_child = child ? ends_too(child) : () => {}
  const gone = new Promise(done => holds.program.on('exit', done))
  holds.program.kill('SIGKILL')
  await gone
  const lives = () => { try { process.kill(child, 0); return true } catch { return false } }
  const next = await start('program')
  is(`after ${js}, whose child lives on`, [lives(), next.over], [true, null])
  end_child()
  next.program.kill('SIGKILL')
  await next.ended
}

// The last byte of each is another one: they open, and whoever reads one hears of it. Then one is cut off.
const files = readdirSync(dir).filter(n => n.length === 64)
for (const f of files) { const bytes = readFileSync(join(dir, f)); bytes[bytes.length - 1] ^= 1; writeFileSync(join(dir, f), bytes) }
for (const host of Object.keys(HOSTS)) {
  const has = await start(host)
  is(host + ' reads other bytes', (await has.ask('/files/' + wrote[0]))[0], 503)
  has.program.kill('SIGKILL')
  await has.ended
}
writeFileSync(join(dir, files[0]), readFileSync(join(dir, files[0])).subarray(0, -1))
for (const host of Object.keys(HOSTS)) { const no = await start(host); is(host + ' names what is damaged', [no.over, no.log.includes(files[0])], [1, true]) }
finish(' on one folder for all')
