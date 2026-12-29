// The work of many_files.mjs, in the browser: `store.ts` itself, asked for what `apps/reader/app/shelf_store.blood` asks of it.
import { store } from '../../hosts/web/ui/src/store.ts'

const APP = 'many_files_trial', ROUNDS = 5, bytes = n => new Uint8Array(n).fill(120)
let s
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i)
const clean = async () => { try { await (await (await navigator.storage.getDirectory()).getDirectoryHandle('blood')).removeEntry(APP, { recursive: true }) } catch (e) { if (e.name !== 'NotFoundError') throw e } }

/** Of five times, the middle one and the longest, in ms. */
const said = all => { const by = all.sort((a, b) => a - b); return { middle: Math.round(by[ROUNDS >> 1]), longest: Math.round(by[ROUNDS - 1]) } }
async function timed(f, before = async () => {}) {
  const all = []
  for (let i = 0; i < ROUNDS; i++) { await before(i); const from = performance.now(); await f(i); all.push(performance.now() - from) }
  return all
}

/** The 50 of a list that was heard again: 40 are there already, 10 are new, and those have words. */
const listed = round => [...range(1000, 40), ...range(100_000 + round * 10, 10)]
const put_list = round => s.write_all([
  ...listed(round).flatMap((id, i) => [{ key: 'story/' + id, bytes: bytes(300) }, ...i >= 40 ? [{ key: 'words/' + id, bytes: bytes(500) }] : []]),
  { key: 'list/top', bytes: bytes(400) },
])
/** What nobody wants any more after that: ten threads, ten stories, and one mark. Before each it is looked at whether it is kept. */
const gone = range(1, 10)
const drop = async (id, from) => { for (const before of from) if (!await s.has('kept/' + id)) await s.remove(before + id) }
async function tidy() {
  await s.keys('')
  for (const name of ['ask', 'new', 'top']) await s.read('list/' + name)
  for (const id of gone) await drop(id, ['thread/'])
  for (const id of gone) await drop(id, ['words/', 'story/'])
  await drop(1, ['seen/'])
}
const put_back = () => s.write_all([...gone.flatMap(id => [{ key: 'thread/' + id, bytes: bytes(20_000) }, { key: 'words/' + id, bytes: bytes(500) }, { key: 'story/' + id, bytes: bytes(300) }]), { key: 'seen/1', bytes: bytes(0) }])
async function read_list() {
  await s.read('list/top')
  for (const id of listed(0)) { await s.read('story/' + id); await s.read('words/' + id) }
}

async function measured(others) {
  await clean()
  // A new one, for the last one still has the folder that is gone.
  s = store(APP, () => {})
  const stories = 300, kept = others > 1000 ? 200 : 50, seen = others - stories - kept
  await s.write_all([
    ...range(10_000, stories).map(id => ({ key: 'story/' + id, bytes: bytes(300) })), ...range(20_000, kept).map(id => ({ key: 'kept/' + id, bytes: bytes(10) })),
    ...range(30_000, seen).map(id => ({ key: 'seen/' + id, bytes: bytes(0) })), ...['ask', 'new'].map(name => ({ key: 'list/' + name, bytes: bytes(400) })),
  ])
  await put_list(0)
  const out = { others }
  for (const prefix of ['', 'kept/', 'seen/']) out['keys "' + prefix + '"'] = said(await timed(() => s.keys(prefix)))
  out['read a list'] = said(await timed(read_list))
  // Both of one round belong together, so the sum is that of each and not of two middles.
  const parts = [], whole = await timed(async i => { const from = performance.now(); await put_list(i + 1); parts.push(performance.now() - from); await tidy() }, put_back)
  out['tidy'] = said(whole.map((ms, i) => ms - parts[i]))
  out['write a list'] = said(parts)
  out['write a list and tidy'] = said(whole)
  return out
}

onmessage = async ({ data: { inside } }) => {
  try {
    if (inside) delete FileSystemFileHandle.prototype.createWritable
    else if (!('createWritable' in FileSystemFileHandle.prototype)) return postMessage({ none: 'this browser has no createWritable' })
    const all = []
    for (const others of [500, 2500]) all.push(await measured(others))
    await clean()
    postMessage({ all })
  } catch (e) { await clean().catch(() => {}); postMessage({ wrong: e?.value ? JSON.stringify(e.value) : String(e) }) }
}
