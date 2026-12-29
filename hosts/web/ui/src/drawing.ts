// A drawing as SVG: it is as sharp at any size, and a server can write it.
import type { Spec, UiHostPixels } from './element.ts'
import type { UiHostDrawing, UiHostPaint, UiHostPen, UiHostShape } from './wire.gen.ts'

/** Numbers in attributes: finite, and no longer than anybody can see. */
export const num = (x: number): string => Number.isFinite(x) ? String(+x.toFixed(3)) : '0'

const color = (rgba: number): [string, string] => [`#${(rgba >>> 8).toString(16).padStart(6, '0')}`, num((rgba & 255) / 255)]

function verbs(s: UiHostShape): string {
  switch (s.is) {
    case 'Rect': return `M${num(s.x)} ${num(s.y)}h${num(s.width)}v${num(s.height)}h${num(-s.width)}Z`
    case 'Round': {
      const r = Math.max(0, Math.min(s.radius, s.width / 2, s.height / 2)), a = `a${num(r)} ${num(r)} 0 0 1 `
      return `M${num(s.x + r)} ${num(s.y)}h${num(s.width - 2 * r)}${a}${num(r)} ${num(r)}v${num(s.height - 2 * r)}${a}${num(-r)} ${num(r)}h${num(2 * r - s.width)}${a}${num(-r)} ${num(-r)}v${num(2 * r - s.height)}${a}${num(r)} ${num(-r)}Z`
    }
    case 'Circle': return arc(s.x, s.y, s.radius, 0, Math.PI * 2)
    case 'Arc': return arc(s.x, s.y, s.radius, s.from, s.to)
    case 'Path': {
      let out = ''
      for (const v of s[0]) {
        switch (v.is) {
          case 'Move': out += `M${num(v[0])} ${num(v[1])}`; break
          case 'Line': out += `L${num(v[0])} ${num(v[1])}`; break
          case 'Quad': out += `Q${num(v[0])} ${num(v[1])} ${num(v[2])} ${num(v[3])}`; break
          case 'Cubic': out += `C${num(v[0])} ${num(v[1])} ${num(v[2])} ${num(v[3])} ${num(v[4])} ${num(v[5])}`; break
          case 'Close': out += 'Z'
        }
      }
      return out
    }
  }
}
function arc(x: number, y: number, r: number, from: number, to: number): string {
  const at = (a: number) => `${num(x + r * Math.cos(a))} ${num(y + r * Math.sin(a))}`
  const by = to - from, size = `${num(r)} ${num(r)}`
  // One arc of SVG cannot go all the way round.
  if (Math.abs(by) >= Math.PI * 2 - 1e-6) return `M${at(from)}A${size} 0 1 1 ${at(from + Math.PI)}A${size} 0 1 1 ${at(from)}Z`
  return `M${at(from)}A${size} 0 ${Math.abs(by) > Math.PI ? 1 : 0} ${by > 0 ? 1 : 0} ${at(to)}`
}

/** Everything of it is within: left, top, right and bottom. */
function bounds(s: UiHostShape): [number, number, number, number] {
  if (s.is === 'Rect' || s.is === 'Round') return [s.x, s.y, s.x + s.width, s.y + s.height]
  if (s.is !== 'Path') return [s.x - s.radius, s.y - s.radius, s.x + s.radius, s.y + s.radius]
  const xs: number[] = [], ys: number[] = []
  for (const v of s[0]) if (v.is !== 'Close') Object.values(v).filter(n => typeof n === 'number').forEach((n, i) => (i % 2 ? ys : xs).push(n))
  return xs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : [0, 0, 0, 0]
}

const MIX: Record<string, string> = { Multiply: 'multiply', Screen: 'screen', Overlay: 'overlay', Darken: 'darken', Lighten: 'lighten', ColorDodge: 'color-dodge', ColorBurn: 'color-burn', HardLight: 'hard-light', SoftLight: 'soft-light', Difference: 'difference', Exclusion: 'exclusion', Hue: 'hue', Saturation: 'saturation', Color: 'color', Luminosity: 'luminosity' }

/** `name` tells the gradients and clips of one drawing from those of another on the page. */
export function svg(d: UiHostDrawing, name: string, pixels: (mark: UiHostPixels) => string): { box: [number, number] | null, kids: Spec[] } {
  const defs: Spec[] = [], root: Spec[] = []
  let into = root
  const saved: Spec[][] = []
  const make = (tag: string, attrs: Record<string, string>, kids: Spec[] = [], text?: string): Spec => ({ tag, attrs, kids, text })
  // What comes after it is inside of it, until the last `Save` is taken back.
  const within = (attrs: Record<string, string>) => { const g = make('g', attrs); into.push(g); into = g.kids }
  const define = (tag: string, attrs: Record<string, string>, kids: Spec[]) => { const id = `${name}-${defs.length}`; defs.push(make(tag, { id, ...attrs }, kids)); return `url(#${id})` }

  const paint = (p: UiHostPaint, on: 'fill' | 'stroke'): Record<string, string> => {
    if (p.is === 'Ink') return { [on]: 'currentColor', [`${on}-opacity`]: num(p[0]) }
    if (p.is === 'Color') { const [c, o] = color(p[0]); return { [on]: c, [`${on}-opacity`]: o } }
    const stops = p.stops.map(s => { const [c, o] = color(s.color); return make('stop', { offset: num(s.at), 'stop-color': c, 'stop-opacity': o }) })
    const units = { gradientUnits: 'userSpaceOnUse' }
    if (p.is === 'Linear') return { [on]: define('linearGradient', { ...units, x1: num(p.x0), y1: num(p.y0), x2: num(p.x1), y2: num(p.y1) }, stops) }
    if (p.is === 'Radial') return { [on]: define('radialGradient', { ...units, cx: num(p.x), cy: num(p.y), r: num(p.radius) }, stops) }
    if (p.is === 'Rings') return { [on]: define('radialGradient', { ...units, fx: num(p.x0), fy: num(p.y0), fr: num(p.r0), cx: num(p.x1), cy: num(p.y1), r: num(p.r1) }, stops) }
    // Only letters come here with one that goes round.
    return { [on]: p.stops[0] ? color(p.stops[0].color)[0] : 'none' }
  }
  /** SVG has no gradient that goes round. A box of html has, and only what `by` covers of it is seen. */
  const around = (p: Extract<UiHostPaint, { is: 'Conic' }>, shape: UiHostShape, edge: number, by: Record<string, string>) => {
    const [x0, y0, x1, y1] = bounds(shape), at = { x: num(x0 - edge), y: num(y0 - edge), width: num(x1 - x0 + 2 * edge), height: num(y1 - y0 + 2 * edge) }
    const mask = define('mask', { maskUnits: 'userSpaceOnUse', ...at }, [make('path', { d: verbs(shape), ...by })])
    const stops = p.stops.map(s => `${color(s.color)[0]}${(s.color & 255).toString(16).padStart(2, '0')} ${num(s.at * 100)}%`).join(',')
    into.push(make('foreignObject', { ...at, mask }, [make('div', { style: `width:100%;height:100%;background:conic-gradient(from ${num(p.from * 180 / Math.PI + 90)}deg at ${num(p.x - x0 + edge)}px ${num(p.y - y0 + edge)}px,${stops})` })]))
  }
  const pen = (p: UiHostPen, over?: string): Record<string, string> => ({
    fill: 'none', ...(over ? { stroke: over } : paint(p.paint, 'stroke')), 'stroke-width': num(p.width), 'stroke-linecap': p.cap.toLowerCase(), 'stroke-linejoin': p.join.toLowerCase(),
    ...(p.dash.length ? { 'stroke-dasharray': p.dash.map(num).join(' '), 'stroke-dashoffset': num(p.shift) } : {}), ...(p.join === 'Miter' ? { 'stroke-miterlimit': num(p.miter) } : {}),
  })

  for (const m of d.marks) {
    switch (m.is) {
      case 'Save': saved.push(into); break
      case 'Restore': into = saved.pop() ?? root; break
      case 'Shift': within({ transform: `translate(${num(m[0])} ${num(m[1])})` }); break
      case 'Scale': within({ transform: `scale(${num(m[0])} ${num(m[1])})` }); break
      case 'Turn': within({ transform: `rotate(${num(m[0] * 180 / Math.PI)})` }); break
      case 'Transform': within({ transform: `matrix(${[m[0].a, m[0].b, m[0].c, m[0].d, m[0].e, m[0].f].map(num).join(' ')})` }); break
      case 'Fade': within({ opacity: num(m[0]) }); break
      case 'Mix': if (MIX[m[0]]) within({ style: `mix-blend-mode:${MIX[m[0]]}` }); break
      case 'Shade': { const [c] = color(m[0].color); within({ style: `filter:drop-shadow(${num(m[0].dx)}px ${num(m[0].dy)}px ${num(m[0].blur / 2)}px ${c}${(m[0].color & 255).toString(16).padStart(2, '0')})` }); break }
      case 'Clip': within({ 'clip-path': define('clipPath', {}, [make('path', { d: verbs(m[0]) })]) }); break
      case 'Fill':
        if (m.paint.is === 'Conic' && m.paint.stops.length) around(m.paint, m.shape, 0, { fill: '#fff', ...(m.even_odd ? { 'fill-rule': 'evenodd' } : {}) })
        else into.push(make('path', { d: verbs(m.shape), ...paint(m.paint, 'fill'), ...(m.even_odd ? { 'fill-rule': 'evenodd' } : {}) })); break
      case 'Stroke':
        if (m.pen.paint.is === 'Conic' && m.pen.paint.stops.length) around(m.pen.paint, m.shape, m.pen.width * (m.pen.join === 'Miter' ? Math.max(1, m.pen.miter) : 1), pen(m.pen, '#fff'))
        else into.push(make('path', { d: verbs(m.shape), ...pen(m.pen) })); break
      case 'Text': {
        const t = m[0]
        into.push(make('text', { x: num(t.x), y: num(t.y), 'font-size': num(t.size), 'font-weight': num(t.weight), 'text-anchor': t.anchor.toLowerCase(), ...(t.italic ? { 'font-style': 'italic' } : {}), ...paint(t.paint, 'fill') }, [], t.text))
        break
      }
      case 'Pixels': {
        const [x, y, w, h] = m.part ?? [0, 0, Number(m.columns), Number(m.rows)]
        into.push(make('svg', { x: num(m.x), y: num(m.y), width: num(m.width), height: num(m.height), viewBox: [x, y, w, h].map(num).join(' '), preserveAspectRatio: 'none' }, [
          make('image', { width: String(m.columns), height: String(m.rows), preserveAspectRatio: 'none', href: pixels(m), ...(m.smooth ? {} : { style: 'image-rendering:pixelated' }) })]))
      }
    }
  }
  return { box: d.box, kids: defs.length ? [make('defs', {}, defs), ...root] : root }
}