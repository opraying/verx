// Shared HostOp materializer for both MVP hosts.
//
// The guest emits one op per line (see ../guest.blood). This applies them to
// whatever elements the backend makes: real DOM elements in the browser, or
// plain objects under Node. The protocol — not the rendering surface — is
// what is being proven, so both hosts must behave the same here.

export function hexDecode(s) {
  const bytes = new Uint8Array(s.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16)
  return new TextDecoder().decode(bytes)
}

// Packed color in the guest's visuals: 0xRRGGBBAA.
export function cssColor(packed) {
  const v = Number(packed) >>> 0
  const a = (v & 0xff) / 255
  if (a === 0) return 'transparent'
  return `rgba(${(v >>> 24) & 0xff},${(v >>> 16) & 0xff},${(v >>> 8) & 0xff},${a})`
}

export class TreeHost {
  constructor(backend, root, hooks) {
    this.backend = backend
    this.hooks = hooks
    this.nodes = new Map()
    this.nodes.set(0, { el: root, kind: 'ui:root', props: {}, frame: null, visuals: null })
    this.pendingMenu = null
    this.menusShown = []
    this.retiredPending = []
  }

  record(node) {
    let r = this.nodes.get(node)
    if (!r) {
      r = { el: this.backend.make('ui:vstack'), kind: 'ui:vstack', props: {}, frame: null, visuals: null }
      this.nodes.set(node, r)
    }
    return r
  }

  apply(lines) {
    for (const line of lines) {
      if (!line || line.startsWith('!')) continue
      const f = line.split('\t')
      const op = f[0]
      const node = Number(f[1])
      switch (op) {
        case 'create': {
          const kind = f[2]
          if (node === 0) { this.record(0).kind = kind; break }
          const el = this.backend.make(kind)
          this.nodes.set(node, { el, kind, props: {}, frame: null, visuals: null })
          this.backend.bind(el, node, kind, this.hooks)
          break
        }
        case 'insert': {
          const parent = this.nodes.get(node0(f[1])) ?? this.record(node0(f[1]))
          const childRec = this.record(Number(f[2]))
          childRec.parent = Number(f[1])
          if (childRec.el === parent.el) break
          let before = Number(f[3]) >= 0 ? this.record(Number(f[3])).el : null
          if (before === childRec.el) before = null
          this.backend.attach(parent.el, childRec.el, before)
          break
        }
        case 'float': {
          const r = this.record(node)
          const within = Number(f[2])
          const o = this.absPos(within)
          const s = this.backend.styleOf(r.el)
          s.position = 'absolute'
          s.zIndex = '31'
          s.left = `${o.x + +f[3]}px`
          s.top = `${o.y + +f[4]}px`
          s.width = `${+f[5]}px`
          s.height = `${+f[6]}px`
          if (f[7] === '1') r.props._hint = true
          r.float = { within }
          this.backend.attach(this.record(0).el, r.el, null)
          this.backend.onFloat?.(node, this.hooks, r.el)
          break
        }
        case 'menu': {
          const r = this.record(node)
          const pos = this.absPos(node)
          this.pendingMenu = { node, items: r.props.items ?? [], context: false, x: pos.x, y: pos.y + (r.frame?.h ?? 0) }
          this.menusShown.push(this.pendingMenu)
          this.backend.onMenu?.(this.pendingMenu, this.hooks, this.record(0).el)
          break
        }
        case 'contextmenu': {
          const within = Number(f[2])
          const o = this.absPos(within)
          const items = parseItems(f[5] ?? '')
          this.pendingMenu = { node, items, context: true, x: o.x + +f[3], y: o.y + +f[4] }
          this.menusShown.push(this.pendingMenu)
          this.backend.onMenu?.(this.pendingMenu, this.hooks, this.record(0).el)
          break
        }
        case 'raise':
          this.backend.raise(this.record(node).el)
          break
        case 'detach': {
          const r = this.record(node)
          delete r.float
          this.backend.detach(r.el)
          break
        }
        case 'destroy': {
          const r = this.nodes.get(node)
          if (r) this.backend.detach(r.el)
          this.nodes.delete(node)
          break
        }
        case 'prop':
          this.prop(node, f[2], f[3] ?? 'x')
          break
        case 'place': {
          const r = this.record(node)
          r.frame = { x: +f[2], y: +f[3], w: +f[4], h: +f[5] }
          const s = this.backend.styleOf(r.el)
          s.position = 'absolute'
          s.left = `${r.frame.x}px`
          s.top = `${r.frame.y}px`
          s.width = `${r.frame.w}px`
          s.height = `${r.frame.h}px`
          break
        }
        case 'visuals': {
          const r = this.record(node)
          r.visuals = { bg: f[2], text: f[3], border: f[4], bw: +f[5], radius: +f[6], opacity: +f[7], hidden: f[8] === '1', fs: +f[9], fw: +f[10] }
          const s = this.backend.styleOf(r.el)
          s.background = cssColor(f[2])
          s.color = cssColor(f[3])
          if (+f[5] > 0) s.border = `${+f[5]}px solid ${cssColor(f[4])}`
          if (+f[6] > 0) s.borderRadius = `${+f[6]}px`
          if (+f[7] < 1) s.opacity = `${+f[7]}`
          if (+f[9] > 0) s.fontSize = `${+f[9]}px`
          if (+f[10] > 0) s.fontWeight = `${+f[10]}`
          s.display = r.visuals.hidden ? 'none' : ''
          break
        }
        case 'retire': {
          this.record(node).props._retiring = true
          if (!this.retiredPending.includes(node)) this.retiredPending.push(node)
          this.backend.onRetire?.(node, this.hooks)
          break
        }
        case 'size': {
          const r = this.record(node)
          r.props.scrollHeight = f[3]
          break
        }
        default:
          break // events/appearance/focus/other: recorded nowhere, harmless here
      }
    }
  }

  prop(node, key, raw) {
    const r = this.record(node)
    if (key === 'items' && raw.startsWith('i')) {
      r.props.items = parseItems(raw.slice(1))
      return
    }
    if (key === 'symbol' && raw.startsWith('h')) {
      const v = hexDecode(raw.slice(1))
      r.props.symbol = v
      this.backend.setText(r.el, SYMBOL_GLYPHS[v] ?? '•')
      this.backend.setAttr(r.el, 'title', v)
      return
    }
    if (key === 'tooltip' && raw.startsWith('h')) {
      this.backend.setAttr(r.el, 'title', hexDecode(raw.slice(1)))
      return
    }
    const isTextField = r.kind.startsWith('ui:text_field') || r.kind.startsWith('ui:search_field')
    if (raw.startsWith('h')) {
      const v = hexDecode(raw.slice(1))
      r.props[key] = v
      if (key === 'placeholder') {
        this.backend.setAttr(r.el, 'placeholder', v)
      } else if (isTextField) {
        if (!this.backend.isFocused(r.el) || v === '' || this.backend.getValue?.(r.el) === v) this.backend.setValue(r.el, v)
      } else if (key === 'text' || key === 'title' || key === 'value') {
        this.backend.setText(r.el, v)
      }
      return
    }
    if (raw.startsWith('b')) {
      const v = raw === 'b1'
      r.props[key] = v
      if (key === 'checked') this.backend.setChecked(r.el, v)
      if (key === 'disabled') this.backend.setDisabled(r.el, v)
      return
    }
    if (raw.startsWith('n')) r.props[key] = Number(raw.slice(1))
  }

  absPos(id) {
    let x = 0, y = 0, cur = id
    const seen = new Set()
    while (cur != null && cur !== 0 && !seen.has(cur)) {
      seen.add(cur)
      const r = this.nodes.get(cur)
      if (!r) break
      if (r.frame) { x += r.frame.x; y += r.frame.y }
      cur = r.parent
    }
    return { x, y }
  }

  find(pred) {
    for (const [id, r] of this.nodes) if (pred(r, id)) return { id, ...r }
    return null
  }

  allText() {
    const out = []
    for (const r of this.nodes.values()) {
      const t = r.props.text ?? r.props.title ?? r.props.value
      if (t) out.push(t)
    }
    return out
  }
}

function node0(s) { return Number(s) }

export function parseItems(s) {
  if (!s) return []
  return s.split(',').filter(Boolean).map((pair) => {
    const [id, label] = pair.split(':')
    return { id: hexDecode(id), label: hexDecode(label ?? '') }
  })
}

export const SYMBOL_GLYPHS = {
  'checkmark.circle.fill': '✓',
  'circle': '○',
}
