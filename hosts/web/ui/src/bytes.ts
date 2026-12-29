// Values as bytes, as core/crossing/wire.blood has them. What a guest says may be anything: nothing is read outside of the bytes, and no list is made longer
// than there are bytes for.
export class Damaged extends Error {}

const text = new TextDecoder()
const utf8 = new TextEncoder()

export class Reader {
  at = 0
  readonly all: Uint8Array
  readonly #view: DataView
  constructor(all: Uint8Array) { this.all = all; this.#view = new DataView(all.buffer, all.byteOffset, all.byteLength) }

  wrong(what: string): never { throw new Damaged(`not a ${what} at byte ${this.at}`) }
  next(n: number): number {
    if (n > this.all.length - this.at) throw new Damaged('the bytes end too early')
    const at = this.at
    this.at += n
    return at
  }
  u8() { return this.all[this.next(1)]! }
  u16() { return this.#view.getUint16(this.next(2), true) }
  u32() { return this.#view.getUint32(this.next(4), true) }
  u64() { return this.#view.getBigUint64(this.next(8), true) }
  i8() { return this.#view.getInt8(this.next(1)) }
  i16() { return this.#view.getInt16(this.next(2), true) }
  i32() { return this.#view.getInt32(this.next(4), true) }
  i64() { return this.#view.getBigInt64(this.next(8), true) }
  f32() { return this.#view.getFloat32(this.next(4), true) }
  f64() { return this.#view.getFloat64(this.next(8), true) }
  bool(): boolean { const x = this.u8(); return x < 2 ? x === 1 : this.wrong('bool') }
  // Each item has a byte at least.
  count(): number { const n = this.u32(); return n <= this.all.length - this.at ? n : this.wrong('count') }
  tag(): number { const n = this.u8(); return n < 255 ? n : this.u32() }
  str(): string { const n = this.count(), at = this.next(n); return text.decode(this.all.subarray(at, at + n)) }
  /** A copy: the bytes it is read from may be written over. */
  bytes(): Uint8Array { const n = this.count(), at = this.next(n); return this.all.slice(at, at + n) }
  many<T>(one: () => T): T[] { const n = this.count(), out: T[] = []; for (let i = 0; i < n; i++) out.push(one()); return out }
  maybe<T>(one: () => T): T | null { const n = this.tag(); return n === 0 ? null : n === 1 ? one() : this.wrong('option') }
  done() { if (this.at !== this.all.length) this.wrong('end') }
}

export class Writer {
  #all = new Uint8Array(256)
  #view = new DataView(this.#all.buffer)
  #n = 0

  #room(n: number): number {
    const at = this.#n
    if (at + n > this.#all.length) {
      const more = new Uint8Array(Math.max(this.#all.length * 2, at + n))
      more.set(this.#all)
      this.#all = more
      this.#view = new DataView(more.buffer)
    }
    this.#n += n
    return at
  }
  // The room first: it may put another view in place.
  u8(x: number) { const at = this.#room(1); this.#all[at] = x }
  u16(x: number) { const at = this.#room(2); this.#view.setUint16(at, x, true) }
  u32(x: number) { const at = this.#room(4); this.#view.setUint32(at, x, true) }
  u64(x: bigint) { const at = this.#room(8); this.#view.setBigUint64(at, x, true) }
  i8(x: number) { this.u8(x) }
  i16(x: number) { this.u16(x) }
  i32(x: number) { this.u32(x) }
  i64(x: bigint) { const at = this.#room(8); this.#view.setBigInt64(at, x, true) }
  f32(x: number) { const at = this.#room(4); this.#view.setFloat32(at, x, true) }
  f64(x: number) { const at = this.#room(8); this.#view.setFloat64(at, x, true) }
  bool(x: boolean) { this.u8(x ? 1 : 0) }
  tag(n: number) { if (n < 0) throw new Error('no such variant'); if (n < 255) this.u8(n); else { this.u8(255); this.u32(n) } }
  bytes(x: Uint8Array) { this.u32(x.length); const at = this.#room(x.length); this.#all.set(x, at) }
  str(x: string) { this.bytes(utf8.encode(x)) }
  many<T>(all: readonly T[], one: (x: T) => void) { this.u32(all.length); for (const x of all) one(x) }
  maybe<T>(x: T | null, one: (x: T) => void) { if (x === null) this.tag(0); else { this.tag(1); one(x) } }
  done(): Uint8Array { return this.#all.slice(0, this.#n) }
}

/** What an operation says instead of its answer: the value of its `fails`. */
export class Failed<E> extends Error {
  readonly value: E
  constructor(value: E) { super('failed'); this.value = value }
}

/** One operation that the browser answers. */
export interface Answers { id: bigint, name: string, answer(r: Reader, beside: Uint8Array): Uint8Array | Promise<Uint8Array> }

/** Runs an operation and writes what came of it: 1 and the answer, or 0 and the failure. */
export function told<T, E>(run: () => T | Promise<T>, put: (w: Writer, x: T) => void, failed?: (w: Writer, x: E) => void): Uint8Array | Promise<Uint8Array> {
  const well = (x: T) => { const w = new Writer(); w.bool(true); put(w, x); return w.done() }
  const badly = (e: unknown) => {
    if (!(e instanceof Failed) || !failed) throw e
    const w = new Writer()
    w.bool(false)
    failed(w, e.value as E)
    return w.done()
  }
  try {
    const x = run()
    return x instanceof Promise ? x.then(well).catch(badly) : well(x)
  } catch (e) { return badly(e) }
}