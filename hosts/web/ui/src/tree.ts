// The declared tree, as `write_tree` of guest/ui/line.blood has it.
import { type Damaged, Reader } from './bytes.ts'
import { KINDS } from './wire.gen.ts'

export type Value = string | number | bigint | boolean
export interface Node {
  /** `vstack`, `heading:1`, or the name a package gave. */
  kind: string
  uid: bigint
  props: Record<string, Value>
  tab: number | null
  portal: number | null
  kids: Node[]
  /** By which a frame names it that says only what is new. */
  key?: bigint
}

const KEYED = 1, NAMED = 4, SLOT = 8, PORTAL = 16, TAB = 32, LASTS = 64
/** Kinds below this have a number that is written down. */
const FIRST_OWN = 256
const DEEPEST = 400

/** `props` and `kinds` are the names by their numbers, from the last frame that had them. */
export function readTree(bytes: Uint8Array, props: string[], kinds: string[]): Node {
  const r = new Reader(bytes)
  const node = (deep: number): Node => {
    if (deep > DEEPEST) r.wrong('tree so deep')
    const raw = r.u16()
    const kind = (raw < FIRST_OWN ? KINDS[raw] : kinds[raw - FIRST_OWN]) ?? r.wrong('kind')
    const has = r.u8()
    // How long it is, for who keeps what was the same.
    if (has & LASTS) r.u32()
    const key = has & KEYED ? r.u64() : undefined
    if (has & NAMED) r.str()
    if (has & SLOT) r.str()
    const portal = has & PORTAL ? r.u32() : null
    const tab = has & TAB ? r.i32() : null
    const own: Record<string, Value> = Object.create(null)
    for (let n = r.tag(); n > 0; n--) {
      const name = props[r.u16()] ?? r.wrong('prop')
      own[name] = value(r)
    }
    const uid = typeof own.uid === 'bigint' ? BigInt.asUintN(64, own.uid) : typeof own.uid === 'number' ? BigInt(own.uid) : 0n
    const kids: Node[] = []
    for (let n = r.tag(); n > 0; n--) kids.push(node(deep + 1))
    return has & LASTS && key !== undefined ? { kind, uid, props: own, tab, portal, kids, key } : { kind, uid, props: own, tab, portal, kids }
  }
  const root = node(0)
  r.done()
  return root
}

/** `tree` with `now` in place of the node that has its key. Null if there is none: then somebody else has another tree than we do. */
export function putIn(tree: Node, now: Node): Node | null {
  if (now.key === undefined) return null
  if (tree.key === now.key) return now
  const into = (n: Node): boolean => n.kids.some((k, i) => { if (k.key !== now.key) return into(k); n.kids[i] = now; return true })
  return into(tree) ? tree : null
}

function value(r: Reader): Value {
  switch (r.tag()) {
    case 0: return r.str()
    case 1: { const n = r.i64(); return n >= Number.MIN_SAFE_INTEGER && n <= Number.MAX_SAFE_INTEGER ? Number(n) : n }
    case 2: return r.f64()
    case 3: return false
    case 4: return true
    case 5: return r.u32()
    default: return r.wrong('value')
  }
}
export type { Damaged }

export const text = (v: Value | undefined): string => typeof v === 'string' ? v : ''
export const number = (v: Value | undefined): number => typeof v === 'number' ? v : typeof v === 'bigint' ? Number(v) : 0
/** What `ui_core.encode_items` wrote: pairs of an id and a label. */
export function items(v: Value | undefined): Array<[string, string]> {
  try {
    const all: unknown = JSON.parse(text(v) || '[]')
    return Array.isArray(all) ? all.filter((p): p is [string, string] => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string') : []
  } catch { return [] }
}
