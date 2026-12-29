// Pixels as files, and drawings that are not for the page.
import { num, svg } from './drawing.ts'
import type { Spec, UiHostPixels } from './element.ts'
import type { PixelsPixels, UiHostDrawing, UiHostLettering, UiHostLineSize } from './wire.gen.ts'

/** Pixels as a file that every browser reads, without packing them: a BMP with alpha. */
export function file(m: Pick<UiHostPixels, 'columns' | 'rows' | 'rgba'>): Uint8Array<ArrayBuffer> {
  const HEAD = 14 + 108, out = new Uint8Array(HEAD + m.rgba.length), v = new DataView(out.buffer)
  out.set([66, 77]); v.setUint32(2, out.length, true); v.setUint32(10, HEAD, true)
  // Rows from the top down are a height below 0.
  v.setUint32(14, 108, true); v.setInt32(18, Number(m.columns), true); v.setInt32(22, -Number(m.rows), true); v.setUint16(26, 1, true); v.setUint16(28, 32, true); v.setUint32(30, 3, true); v.setUint32(34, m.rgba.length, true)
  // Where red, green, blue and alpha are, and that they are sRGB.
  v.setUint32(54, 0xff, true); v.setUint32(58, 0xff00, true); v.setUint32(62, 0xff0000, true); v.setUint32(66, 0xff000000, true); v.setUint32(70, 0x73524742, true)
  for (let i = 0; i < m.rgba.length; i += 4) {
    const a = m.rgba[i + 3]!
    for (let k = 0; k < 3; k++) out[HEAD + i + k] = a === 255 || !a ? m.rgba[i + k]! : Math.min(255, Math.round(m.rgba[i + k]! * 255 / a))
    out[HEAD + i + 3] = a
  }
  return out
}
function inside(bytes: Uint8Array): string {
  let all = ''
  for (let i = 0; i < bytes.length; i += 0x8000) all += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return 'data:image/bmp;base64,' + btoa(all)
}

const SVG = 'http://www.w3.org/2000/svg'
function made(s: Spec, svg: boolean): Element {
  const e = svg ? document.createElementNS(SVG, s.tag) : document.createElement(s.tag)
  for (const k in s.attrs) e.setAttribute(k, s.attrs[k]!)
  if (s.text) e.textContent = s.text
  for (const k of s.kids) e.append(made(k, svg && s.tag !== 'foreignObject'))
  return e
}

/** `MOST_ACROSS` of ui/engine/host/render.blood. */
const MOST = 8192
const font = (at: Element) => getComputedStyle(at).fontFamily

/** What a canvas of this size would show, black where it has no color of its own. Null if it cannot be drawn. */
export async function render(at: Element, d: UiHostDrawing, width: number, height: number, scale: number): Promise<PixelsPixels | null> {
  const wide = Math.ceil(width * scale - 0.001), high = Math.ceil(height * scale - 0.001)
  if (!(wide >= 1 && high >= 1 && wide <= MOST && high <= MOST)) return null
  try {
    // A picture loads nothing from elsewhere, so what is in it is written into it.
    const { box, kids } = svg(d, 'r', m => inside(file(m)))
    const all = made({ tag: 'svg', attrs: { width: String(wide), height: String(high), viewBox: `0 0 ${num(box?.[0] ?? width)} ${num(box?.[1] ?? height)}`, style: 'color:#000', 'font-family': font(at) }, kids }, true)
    const picture = new Image()
    picture.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(all))
    await picture.decode()
    const paper = new OffscreenCanvas(wide, high).getContext('2d')
    if (!paper) return null
    paper.drawImage(picture, 0, 0, wide, high)
    const { data } = paper.getImageData(0, 0, wide, high), dots = new Uint8Array(data.buffer)
    for (let i = 0; i < dots.length; i += 4) { const a = dots[i + 3]!; if (a < 255) for (let k = 0; k < 3; k++) dots[i + k] = Math.round(dots[i + k]! * a / 255) }
    return { wide: BigInt(wide), high: BigInt(high), dots }
  } catch (e) { console.warn('a drawing could not be made a picture', e); return null }
}

/** How much room lines of text take. */
export function sizes(at: Element, lines: UiHostLettering[]): UiHostLineSize[] {
  const paper = new OffscreenCanvas(1, 1).getContext('2d')
  return lines.map(l => {
    if (!paper) return { width: 0, above: 0, below: 0 }
    paper.font = `${l.italic ? 'italic ' : ''}${l.weight} ${num(l.size)}px ${font(at)}`
    const m = paper.measureText(l.text)
    return { width: m.width, above: m.fontBoundingBoxAscent, below: m.fontBoundingBoxDescent }
  })
}
