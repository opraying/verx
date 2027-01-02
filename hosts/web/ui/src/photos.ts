// Photos that the user chooses, or takes with the camera of a phone: caps/photo_panel. The panels are those of the browser.
//
// What is written beside the picture, as the place and the time, is taken out of the file without touching the picture. Only which way is up stays.
import { Failed } from './bytes.ts'
import { active, lent, type Turn } from './given.ts'
import type { FilePanelFile, PhotoPanelAnswer, PhotoPanelPhotoPanels, TroubleTrouble } from './wire.gen.ts'

const trouble = (kind: TroubleTrouble['kind'], why: string) => new Failed<TroubleTrouble>({ kind, why })
const word = (b: Uint8Array, at: number, n = 4) => String.fromCharCode(...b.subarray(at, at + n))

/** Which way is up, from 1 to 8, in what a camera wrote: an APP1 of a JPEG. */
function turnOf(b: Uint8Array): number | null {
  if (word(b, 4) !== 'Exif' || b.length < 18) return null
  const v = new DataView(b.buffer, b.byteOffset + 10, b.length - 10), little = v.getUint16(0) === 0x4949
  try {
    const at = v.getUint32(4, little)
    for (let i = 0; i < v.getUint16(at, little); i++) if (v.getUint16(at + 2 + i * 12, little) === 0x112) return v.getUint16(at + 10 + i * 12, little)
  } catch { /* It ends too early. */ }
  return null
}
/** With the way up alone. */
const turned = (n: number) => new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, n, 0, 0, 0, 0, 0, 0])

/** The parts that stay of a JPEG, up to its end: a phone writes a second picture or a film behind it. Null if it is not as it should be. */
function jpeg(b: Uint8Array): Uint8Array[] | null {
  const out = [b.subarray(0, 2)]
  let up = 1, at = 2, drawn = false
  for (;;) {
    while (b[at] === 0xff && b[at + 1] === 0xff) at++
    if (at + 2 > b.length || b[at] !== 0xff) return null
    const kind = b[at + 1]!
    if (kind === 0xd9) { out.push(b.subarray(at, at + 2)); break }
    const end = at + 2 + (b[at + 2]! << 8 | b[at + 3]!), part = b.subarray(at, end)
    if (end < at + 4 || end > b.length) return null
    if (kind === 0xe1) up = turnOf(part) ?? up
    // Of what programs wrote only how the colors are meant stays: JFIF, a profile and the mark of Adobe.
    else if (!(kind === 0xfe || kind > 0xe0 && kind < 0xf0 && kind !== 0xee && !(kind === 0xe2 && word(part, 4, 11) === 'ICC_PROFILE'))) out.push(part)
    at = end
    if (kind !== 0xda) continue
    // The picture itself, to the next mark that is none of its own.
    drawn = true
    const from = at
    while (at < b.length && !(b[at] === 0xff && b[at + 1] !== 0 && !(b[at + 1]! >= 0xd0 && b[at + 1]! <= 0xd7))) at++
    out.push(b.subarray(from, at))
  }
  if (!drawn) return null
  if (up > 1 && up < 9) out.splice(1, 0, turned(up))
  return out
}
/** The same of a PNG, one that moves too. */
function png(b: Uint8Array): Uint8Array[] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.length), out = [b.subarray(0, 8)]
  for (let at = 8; at + 12 <= b.length;) {
    const end = at + 12 + v.getUint32(at), kind = word(b, at + 4)
    if (end > b.length) return null
    if (!['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'].includes(kind)) out.push(b.subarray(at, end))
    if (kind === 'IEND') return out
    at = end
  }
  return null
}
/** The same of a WebP that moves: its parts, with their sizes the other way round. */
function webp(b: Uint8Array): Uint8Array[] {
  const v = new DataView(b.buffer, b.byteOffset, b.length), out: Uint8Array[] = []
  let size = 4
  for (let at = 12; at + 8 <= b.length;) {
    const kind = word(b, at), end = Math.min(b.length, at + 8 + v.getUint32(at + 4, true) + (v.getUint32(at + 4, true) & 1))
    if (kind !== 'EXIF' && kind !== 'XMP ') {
      const part = b.slice(at, end)
      // It says at the front that there are some.
      if (kind === 'VP8X') part[8]! &= ~0x0c
      out.push(part)
      size += part.length
    }
    at = end
  }
  const head = b.slice(0, 12)
  new DataView(head.buffer).setUint32(4, size, true)
  return [head, ...out]
}
const moves = (b: Uint8Array) => { const head = word(b, 0, 3) === 'GIF' ? 'GIF' : word(b, 0, Math.min(b.length, 4096)); return head === 'GIF' || head.startsWith('\x89PNG') && head.includes('acTL') || head.startsWith('RIFF') && head.includes('ANIM') }

/** One photo as the app gets it. `largest`: its longer side at most, or 0. `plain`: always a JPEG. */
async function made(f: File, largest: number, plain = false): Promise<FilePanelFile> {
  const b = new Uint8Array(await f.arrayBuffer()), is = b[0] === 0xff && b[1] === 0xd8 ? 'jpeg' : word(b, 0) === '\x89PNG' ? 'png' : ''
  const give = (all: Blob, kind: string) => { const name = `${f.name.replace(/\.[^.]*$/, '') || 'photo'}.${kind}`; return { name, address: lent(all, name) } }
  const still = !moves(b)
  if (!still && !plain && !is) return word(b, 0, 3) === 'GIF' ? give(new Blob([b], { type: 'image/gif' }), 'gif') : give(new Blob(webp(b) as Uint8Array<ArrayBuffer>[], { type: 'image/webp' }), 'webp')
  const bare = is === 'jpeg' ? jpeg(b) : is === 'png' && !plain ? png(b) : null
  const kept = () => give(new Blob(bare as Uint8Array<ArrayBuffer>[], { type: 'image/' + is }), is === 'jpeg' ? 'jpg' : 'png')
  if (bare && (!largest || !still)) return kept()
  const map = await createImageBitmap(f, { imageOrientation: 'from-image' }), by = largest ? Math.min(1, largest / Math.max(map.width, map.height)) : 1
  if (bare && by === 1) { map.close(); return kept() }
  const on = document.createElement('canvas'), pen = on.getContext('2d')
  on.width = Math.max(1, Math.round(map.width * by))
  on.height = Math.max(1, Math.round(map.height * by))
  if (!pen) throw new Error('no canvas')
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(map, 0, 0, on.width, on.height)
  map.close()
  // One that may be seen through stays so.
  const kind = !plain && (is === 'png' || word(b, 0) === 'RIFF') ? 'png' : 'jpeg'
  const all = await new Promise<Blob | null>(done => on.toBlob(done, 'image/' + kind, 0.9))
  if (!all) throw new Error('too large')
  return give(all, kind === 'png' ? 'png' : 'jpg')
}

/** Only where a browser opens the camera for a page: elsewhere it would be the panel for files. */
const camera = () => 'capture' in HTMLInputElement.prototype

export function photos(turn: Turn): PhotoPanelPhotoPanels {
  let last = 0n, now: { number: bigint, answer: PhotoPanelAnswer } | null = null
  const drop = (a: PhotoPanelAnswer) => { if (a.is === 'Photos') for (const f of a.files) URL.revokeObjectURL(f.address.replace(/#.*$/s, '')) }
  const end = () => { if (now) drop(now.answer); now = null }
  const open = (most: number, largest: number, takes: boolean) => {
    if (!active()) throw trouble('NotNow', 'A browser opens a panel only when the user presses something')
    end()
    const mine = now = { number: ++last, answer: { is: 'Waiting' } as PhotoPanelAnswer }, e = document.createElement('input')
    const came = (a: PhotoPanelAnswer) => { if (now !== mine) { drop(a); return } mine.answer = a; turn.ring('photo_panel.answered') }
    const left = () => came({ is: 'Not', 0: { kind: 'Cancelled', why: 'It was left without an answer' } })
    e.type = 'file'
    e.accept = 'image/*'
    e.multiple = most > 1
    if (takes) e.setAttribute('capture', 'environment')
    e.addEventListener('cancel', left)
    e.addEventListener('change', async () => {
      // A browser has no word for how many at most.
      const all = [...e.files!].slice(0, most), files: FilePanelFile[] = []
      if (!all.length) return left()
      // One after the other: a phone has no room for many of them at once.
      for (const f of all) try { files.push(await made(f, largest, takes)) } catch { /* It is missed. */ }
      came(files.length ? { is: 'Photos', files, missed: all.length - files.length } : { is: 'Not', 0: { kind: 'Failed', why: 'The photos could not be loaded' } })
    })
    e.click()
    return mine.number
  }
  return {
    choose(w) { if (!w.most) throw trouble('Failed', 'Not a single photo was asked for'); return open(w.most, w.largest, false) },
    take(largest) { if (!camera()) throw trouble('Missing', 'There is no camera to take a photo with'); return open(1, largest, true) },
    can_take: camera,
    answer: number => now?.number === number ? now.answer : { is: 'Over' },
    end(number) { if (now?.number === number) end() },
  }
}
