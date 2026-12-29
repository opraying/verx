// What an app keeps, in the browser's own files (OPFS): `fx.store.Store` for work, which may wait. One file for each value, in a folder of this app.
import { Failed } from './bytes.ts'
import type { FxStoreDoing, FxStoreStore, FxStoreStoreError, FxStoreWhy } from './wire.gen.ts'

const utf8 = new TextEncoder()
/** The name of a file for any text, as `Store.Files` makes it: no folder can be named with it, and it is none that a disk takes for another one. */
const safe = (key: string) => Array.from(utf8.encode(key), (b, i) => (b >= 97 && b <= 122 || b >= 48 && b <= 57 || b === 45 || b === 95 || b === 46 && i > 0) ? String.fromCharCode(b) : '%' + b.toString(16).toUpperCase().padStart(2, '0')).join('')
/** A browser writes beside the file under a name that ends otherwise, and may leave that behind when it dies. */
const END = '.v', LONGEST = 200
const keyOf = (name: string): string | null => {
  if (!name.endsWith(END)) return null
  try { const key = decodeURIComponent(name.slice(0, -END.length)); return safe(key) + END === name ? key : null } catch { return null }
}
const order = (a: string, b: string) => {
  const x = utf8.encode(a), y = utf8.encode(b)
  for (let i = 0; i < x.length && i < y.length; i++) if (x[i] !== y[i]) return x[i]! - y[i]!
  return x.length - y.length
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n })
const sum = (bytes: Uint8Array) => { let c = ~0; for (const b of bytes) c = TABLE[(c ^ b) & 255]! ^ c >>> 8; return ~c >>> 0 }

/** So much is written at once. Chrome says why it stopped only if all of it was passed on; of more it may say nothing but that it could not pass it on. */
const PIECE = 1 << 16
/** As on the disk of a computer: the app sees "no space left" as it would there. */
const FULL = 28
function why(e: unknown): FxStoreWhy {
  const name = e instanceof Error || e instanceof DOMException ? e.name : ''
  if (name === 'QuotaExceededError') return { is: 'File', kind: { is: 'Other', code: FULL } }
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NoModificationAllowedError') return { is: 'File', kind: { is: 'Denied' } }
  return { is: 'Other', text: e instanceof Error ? e.message : String(e) }
}
const missing = (e: unknown) => e instanceof DOMException && e.name === 'NotFoundError'
const failed = (doing: FxStoreDoing, key: string, why: FxStoreWhy) => new Failed<FxStoreStoreError>({ doing, key, why })

/** For a browser without `createWritable` (Safari before 26), in work: it has only a way to write into the file itself. So all is written beside it first, and what is beside it counts
 *  if the file is not whole: whenever the browser dies, one of the two is. */
const BESIDE = '.n'
interface Inside { truncate(n: number): void, write(b: Uint8Array, o: { at: number }): number, flush(): void, close(): void }
async function into(at: FileSystemDirectoryHandle, name: string, all: Uint8Array) {
  const to = await (await at.getFileHandle(name, { create: true }) as unknown as { createSyncAccessHandle(): Promise<Inside> }).createSyncAccessHandle()
  try {
    to.truncate(0)
    for (let i = 0; i < all.length;) { const n = to.write(all.subarray(i, i + PIECE), { at: i }); if (!n) throw new DOMException('', 'QuotaExceededError'); i += n }
    to.flush()
  } finally { to.close() }
}
const bytesOf = async (at: FileSystemDirectoryHandle, name: string) => new Uint8Array(await (await (await at.getFileHandle(name)).getFile()).arrayBuffer())
const isWhole = (all: Uint8Array) => all.length >= 4 && new DataView(all.buffer).getUint32(0) === sum(all.subarray(4))
const gone = (at: FileSystemDirectoryHandle, name: string) => at.removeEntry(name).catch(e => { if (!missing(e)) throw e })
const bytesOr = (at: FileSystemDirectoryHandle, name: string) => bytesOf(at, name).catch(e => { if (missing(e)) return null; throw e })

/** What counts, with its sum before it. An empty file with nothing beside it is one that was only begun: nothing was there before. */
async function there(at: FileSystemDirectoryHandle, name: string): Promise<Uint8Array | null | 'damaged'> {
  // Another tab may write it meanwhile, see `looks`: then it came to its end between one file and the other, or took away the one that was being read. The next look finds what it wrote.
  for (let left = 3; ; left--) {
    try {
      const all = await bytesOr(at, name)
      if (!all || isWhole(all)) return all
      const beside = await bytesOr(at, name + BESIDE)
      if (beside && isWhole(beside)) return beside
      if (left <= 1) return all.length ? 'damaged' : null
    } catch (e) { if (left <= 1 || !(e instanceof DOMException && e.name === 'NotReadableError')) throw e }
  }
}
/** Writes into the file itself, with the same beside it. At any time one of the two is whole, or there is no file. */
async function inside(at: FileSystemDirectoryHandle, name: string, all: Uint8Array, had: boolean) {
  if (had) {
    // The last time it did not come to an end, and only the one beside it is whole. It goes to its place before another one is written there; if that fails it stays.
    const is = await bytesOf(at, name), beside = isWhole(is) ? null : await bytesOr(at, name + BESIDE)
    if (beside && isWhole(beside)) await into(at, name, beside)
    // It was only begun, so nothing was there.
    else if (!is.length) { await gone(at, name); had = false }
  }
  try { await into(at, name + BESIDE, all) } catch (e) { await gone(at, name + BESIDE).catch(() => {}); throw e }
  try { await into(at, name, all) } catch (e) {
    if (!had) { await gone(at, name); await gone(at, name + BESIDE); throw e }
    if (isWhole(await bytesOf(at, name))) { await gone(at, name + BESIDE); throw e }
    // The file is not whole any more, so the one beside it counts, and nothing failed.
    return
  }
  // It does not count beside a whole one.
  await gone(at, name + BESIDE).catch(() => {})
}

/** The lock of what an app keeps. Tabs of one browser have the same files, and so has all work of one page: a file that is new is there and empty before it is written. */
export const lockOf = (app: string) => 'blood/' + safe(app)
/** In milliseconds: how long one who reads waits for one who writes, and for how long after that the next ones do not. */
const WAITS = 300, AGAIN = 3000

/** `app` tells the apps of one site apart. `first` is called before something is written for the first time. */
export function store(app: string, first: () => void): FxStoreStore {
  let folder: Promise<FileSystemDirectoryHandle> | undefined, wrote = false
  const open = () => folder ??= (async () => {
    let at = await navigator.storage.getDirectory()
    for (const name of ['blood', safe(app), 'store']) at = await at.getDirectoryHandle(name, { create: true })
    return at
  })().catch(e => { folder = undefined; throw e })
  const alone = <T>(f: () => Promise<T>): Promise<T> => navigator.locks.request(lockOf(app), f) as Promise<T>
  /** Until when nobody waits, for somebody did in vain. */
  let without = 0
  /** Waits for what another tab writes, but not for long: a tab that is not seen is slow, and on a phone it may stand still in the middle. Without the lock each value is still a whole one, but of
   *  several that are written together some may be there and others not yet. */
  const looks = async <T>(f: () => Promise<T>): Promise<T> => {
    const now = performance.now()
    let began = false
    try {
      return await navigator.locks.request(lockOf(app), { mode: 'shared', ...now < without ? { ifAvailable: true } : { signal: AbortSignal.timeout(WAITS) } }, lock => { began = true; without = lock ? 0 : performance.now() + AGAIN; return f() }) as T
    } catch (e) { if (began) throw e }
    without = performance.now() + AGAIN
    return f()
  }
  const doing = async <T>(what: FxStoreDoing, key: string, f: (at: FileSystemDirectoryHandle, name: string) => Promise<T>): Promise<T> => {
    const name = safe(key)
    if (what !== 'Keys' && (!name || name.length > LONGEST)) throw failed(what, key, { is: 'BadKey' })
    try { return await f(await open(), name + END) } catch (e) {
      // The user may have thrown away what the site kept, and the folder with it.
      if (missing(e)) folder = undefined
      throw e instanceof Failed ? e : failed(what, key, why(e))
    }
  }

  // These have the lock already, for one that is asked for twice waits for itself.
  const s = {
    read: (key: string) => doing('Read', key, async (at, name) => {
      const is = await there(at, name)
      if (is === 'damaged') throw failed('Read', key, { is: 'Other', text: 'what was kept is damaged' })
      return is && is.subarray(4)
    }),
    write: (key: string, bytes: Uint8Array) => doing('Write', key, async (at, name) => {
      if (!wrote) { wrote = true; first() }
      const all = new Uint8Array(4 + bytes.length)
      new DataView(all.buffer).setUint32(0, sum(bytes))
      all.set(bytes, 4)
      const had = await at.getFileHandle(name).then(() => true, e => { if (missing(e)) return false; throw e })
      if (!('createWritable' in FileSystemFileHandle.prototype)) return inside(at, name, all, had)
      // One that was removed may have left something there, which would count while the new file is not whole. An empty one there says to `keys` that this one is only begun.
      if (!had) { await gone(at, name + BESIDE); await at.getFileHandle(name + BESIDE, { create: true }) }
      // It takes the place of the old one when it is closed, and not before.
      const to = await (await at.getFileHandle(name, { create: true })).createWritable()
      try { for (let i = 0; i < all.length; i += PIECE) await to.write(all.subarray(i, i + PIECE)); await to.close() } catch (e) {
        await to.abort().catch(() => {})
        // Nothing was there, so nothing is.
        if (!had) await gone(at, name).then(() => gone(at, name + BESIDE)).catch(() => {})
        throw e
      }
      // The file is whole, so what is beside it does not count any more.
      await gone(at, name + BESIDE).catch(() => {})
    }),
    // The file first: without it there is nothing, whatever lies beside it.
    remove: (key: string) => doing('Remove', key, async (at, name) => { await gone(at, name); await gone(at, name + BESIDE) }),
    keys: (prefix: string) => doing('Keys', prefix, async at => {
      const names = new Set<string>(), all: string[] = []
      for await (const name of (at as unknown as { keys(): AsyncIterable<string> }).keys()) names.add(name)
      for (const name of names) {
        const key = keyOf(name)
        // Only one with something beside it may be no more than begun. To look into each takes a second for a few thousand.
        if (key?.startsWith(prefix) && (!names.has(name + BESIDE) || await there(at, name) !== null)) all.push(key)
      }
      return all.sort(order)
    }),
    has: (key: string) => doing('Read', key, async (at, name) => (await there(at, name)) !== null),
    async write_all(entries: Array<{ key: string, bytes: Uint8Array }>) { for (const e of entries) await s.write(e.key, e.bytes) },
    async clear(prefix: string) { for (const key of await s.keys(prefix)) await s.remove(key) },
  }
  return {
    read: key => looks(() => s.read(key)), keys: prefix => looks(() => s.keys(prefix)), has: key => looks(() => s.has(key)),
    write: (key, bytes) => alone(() => s.write(key, bytes)), remove: key => alone(() => s.remove(key)), write_all: entries => alone(() => s.write_all(entries)), clear: prefix => alone(() => s.clear(prefix)),
  }
}

/** For the thread of the page, which cannot wait: it says that it has a store, for the app is the same one there, and does nothing. */
export function storeElsewhere(): FxStoreStore {
  const no = (): never => { throw new Error('what is kept can only be asked for in work, not while the page is made') }
  return { read: no, write: no, remove: no, keys: no, has: no, write_all: no, clear: no }
}
