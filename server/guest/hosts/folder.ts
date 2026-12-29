// `blobs.Blobs` in a folder, for Node and Bun: the same files as `Blobs.Folder` in data/blobs/folder.blood, which says why they are as they are. A program and Node may take turns with one
// folder. They cannot have it at the same time: all of them take the same lock on the same file.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, mkdirSync, openSync, readdirSync, readSync, unlinkSync } from 'node:fs'
import * as real from 'node:fs/promises'
import { Damaged, Reader, Writer } from '../../../hosts/web/ui/src/bytes.ts'
import { putBlobsInfo, takeBlobsInfo, type BlobsBlobs, type BlobsInfo, type BlobsOnly } from '../../../hosts/web/ui/src/wire.gen.ts'
import type { Ability } from './abilities.ts'
import { checked, no } from './blobs.ts'

const utf8 = new TextEncoder(), MAGIC = utf8.encode('blood blob 1\n'), START = MAGIC.length + 4, LONGEST = 4096
const sum = (x: string | Uint8Array) => createHash('sha256').update(x).digest('hex')
const code = (e: unknown) => (e as { code?: string } | undefined)?.code
const damaged = (dir: string, name: string) => new Damaged(`the file ${dir}/${name} is damaged: put back that of a backup, or take it away`)

/** What a file says of itself, from its first bytes, and where its content begins. */
function said(first: Uint8Array, size: number): { info: BlobsInfo, begin: number } {
  if (first.length < START || MAGIC.some((b, i) => first[i] !== b)) throw new Damaged('it does not begin as it should')
  const n = new DataView(first.buffer, first.byteOffset).getUint32(MAGIC.length, true), begin = START + n
  if (n > LONGEST || begin > first.length) throw new Damaged('it is too short')
  const r = new Reader(first.slice(START, begin)), info = takeBlobsInfo(r)
  r.done()
  if (BigInt(begin) + info.size !== BigInt(size)) throw new Damaged('it has another length')
  return { info, begin }
}
function written(info: BlobsInfo, bytes: Uint8Array): Uint8Array {
  const w = new Writer()
  putBlobsInfo(w, info)
  const head = w.done(), all = new Uint8Array(START + head.length + bytes.length)
  all.set(MAGIC)
  new DataView(all.buffer).setUint32(MAGIC.length, head.length, true)
  all.set(head, START)
  all.set(bytes, START + head.length)
  return all
}

/**
 * Takes the lock that Blood takes, flock(2) on `.folder.lock`, for as long as this process lives. Neither Node nor Bun has that call. The file stays open: a number is closed by nobody, and
 * `O_CLOEXEC` keeps it from the programs that are started later, which would hold the lock when this one is gone.
 */
function lock(dir: string) {
  const { platform } = process, path = dir + '/.folder.lock', taken = () => new Error(`${dir} is in use by another program, and only one may have it`)
  const how = constants.O_RDWR | constants.O_CREAT | constants.O_NOFOLLOW
  if (platform === 'darwin') {
    // O_EXLOCK, with O_NONBLOCK so that it says no and does not wait, and O_CLOEXEC.
    try { openSync(path, how | constants.O_NONBLOCK | 0x20 | 0x1000000, 0o644) } catch (e) { throw code(e) === 'EAGAIN' ? taken() : e }
  } else if (platform === 'linux') {
    const file = openSync(path, how | 0o2000000, 0o644)
    // The lock belongs to the opened file and not to whoever asked for it, so it is still there when this command has ended.
    const { status, error, stderr } = spawnSync('flock', ['-n', '3'], { stdio: ['ignore', 'ignore', 'pipe', file] })
    if (status === 0) return
    closeSync(file)
    if (code(error) === 'ENOENT') throw new Error(`to have ${dir} alone, the command flock is needed, and it is not on this machine: it is in the package util-linux`)
    throw status === 1 && !String(stderr ?? '').trim() ? taken() : new Error(`${path} cannot be locked: ${String(error ?? stderr)}`)
  } else throw new Error(`on ${platform} there is no way to have ${dir} alone, so a folder is only for macOS and Linux`)
}

interface One { info: BlobsInfo, sort: Buffer }
/** All that there are, in the order of the bytes of their names. That of the strings of JavaScript is another. */
class Known {
  #all: One[] = []
  /** Where it is, or would be. */
  #at(sort: Buffer) {
    let from = 0, to = this.#all.length
    while (from < to) { const mid = (from + to) >> 1; if (Buffer.compare(this.#all[mid]!.sort, sort) < 0) from = mid + 1; else to = mid }
    return from
  }
  get(key: string) { const one = this.#all[this.#at(Buffer.from(key))]; return one?.info.key === key ? one.info : null }
  put(key: string, info: BlobsInfo | null) {
    const sort = Buffer.from(key), at = this.#at(sort)
    this.#all.splice(at, this.#all[at]?.info.key === key ? 1 : 0, ...info ? [{ info, sort }] : [])
  }
  page(prefix: string, after: string, most: number) {
    const [p, a] = [Buffer.from(prefix), Buffer.from(after)], items: BlobsInfo[] = []
    for (let i = this.#at(Buffer.compare(a, p) < 0 ? p : a); i < this.#all.length; i++) {
      const { info } = this.#all[i]!
      if (info.key === after) continue
      if (!info.key.startsWith(prefix)) break
      if (items.length === most) return { items, more: true }
      items.push(info)
    }
    return { items, more: false }
  }
}

function all_in(dir: string): Known {
  const known = new Known(), first = new Uint8Array(START + LONGEST)
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') && name.includes('.blood-tmp-')) { unlinkSync(dir + '/' + name); continue }
    if (!/^[0-9a-f]{64}$/.test(name)) continue
    const file = openSync(dir + '/' + name, constants.O_RDONLY)
    try {
      const { info } = said(first.subarray(0, readSync(file, first, 0, first.length, 0)), fstatSync(file).size)
      if (sum(info.key) !== name) throw new Damaged('it is that of another name')
      known.put(info.key, info)
    } catch (e) { throw e instanceof Damaged ? damaged(dir, name) : e } finally { closeSync(file) }
  }
  return known
}

/** All from one opened file, so that they belong together whatever is put in its place meanwhile. */
async function piece(dir: string, name: string, from: bigint, most: bigint) {
  let file
  try { file = await real.open(dir + '/' + name, 'r') } catch (e) { if (code(e) === 'ENOENT') return null; throw e }
  const read = async (at: number, n: number) => {
    const into = new Uint8Array(n)
    let got = 0
    while (got < n) { const { bytesRead } = await file.read(into, got, n - got, at + got); if (!bytesRead) break; got += bytesRead }
    return into.subarray(0, got)
  }
  try {
    const { info, begin } = said(await read(0, START + LONGEST), (await file.stat()).size)
    const at = from < info.size ? from : info.size, n = most < info.size - at ? most : info.size - at
    const bytes = await read(begin + Number(at), Number(n))
    if (bytes.length !== Number(n) || n === info.size && sum(bytes) !== info.version) throw damaged(dir, name)
    return { info, bytes }
  } catch (e) { throw e instanceof Damaged ? damaged(dir, name) : e } finally { await file.close() }
}
/** What changes the folder. e2e/hosts/hosts/torn.mjs has one that stops in the middle. */
type Disk = Pick<typeof real, 'open' | 'rename' | 'unlink'>
let count = 0
/** On the disk when it returns, and the old one or the new one if it is cut off. `all_in` knows the name of what is left then, and so does Blood. */
async function replace(disk: Disk, dir: string, name: string, bytes: Uint8Array) {
  const half = `${dir}/.${name}.blood-tmp-${process.pid}-${count++}`
  try {
    const file = await disk.open(half, 'wx', 0o644)
    try { await file.writeFile(bytes); await file.sync() } finally { await file.close() }
    await disk.rename(half, dir + '/' + name)
  } catch (e) { await disk.unlink(half).catch(() => {}); throw e }
  await flush(disk, dir)
}
async function flush(disk: Disk, dir: string) { const file = await disk.open(dir, 'r'); try { await file.sync() } finally { await file.close() } }

const allows = (only: BlobsOnly, there: BlobsInfo | null) => only.is === 'Always' || (only.is === 'Absent' ? !there : there?.version === only.version)

/** Once, before `listen`; it is the same for all requests. It fails if another program has the folder, if one of the files is damaged, and where there is no lock to be had. */
export function folder(dir: string): Ability {
  mkdirSync(dir, { recursive: true })
  lock(dir)
  return checked(() => null, kept(dir))
}
/** The same without the lock and without looking at what is asked for: only for `folder` and its tests. */
export function kept(dir: string, disk: Disk = real): BlobsBlobs {
  const known = all_in(dir)
  // One changes something at a time. Whoever reads does not wait for these.
  let last: Promise<unknown> = Promise.resolve()
  const in_turn = <T>(f: () => Promise<T>): Promise<T> => { const mine = last.then(f); last = mine.catch(() => {}); return mine }
  /** After a failure the file may be the old one or the new one: what is in the folder is so. */
  const changing = async (key: string, f: () => Promise<void>) => { try { await f() } catch (e) { try { known.put(key, (await piece(dir, sum(key), 0n, 0n))?.info ?? null) } catch {} throw e } }
  return {
    head: key => known.get(key),
    read: (key, from, most) => piece(dir, sum(key), from, most),
    write: (key, kind, only, bytes) => in_turn(async () => {
      if (!allows(only, known.get(key))) no({ is: 'Changed' })
      const info = { key, kind, size: BigInt(bytes.length), version: sum(bytes), at: BigInt(Date.now()) }
      await changing(key, () => replace(disk, dir, sum(key), written(info, bytes)))
      known.put(key, info)
      return info
    }),
    remove: key => in_turn(async () => {
      if (known.get(key)) await changing(key, async () => { await disk.unlink(dir + '/' + sum(key)); known.put(key, null); await flush(disk, dir) })
    }),
    list: (prefix, after, most) => known.page(prefix, after, Number(most)),
  }
}
