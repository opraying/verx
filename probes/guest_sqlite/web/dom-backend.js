// Browser backend for the shared materializer: elements are real DOM nodes,
// placed absolutely where the guest's layout put them.

function tagFor(kind) {
  if (kind.startsWith('ui:heading:')) return `h${Math.min(6, Math.max(1, Number(kind.split(':').pop()) || 1))}`
  switch (kind) {
    case 'ui:button': case 'ui:menu_button': return 'button'
    case 'ui:row_button': return 'div'
    case 'ui:text_field': case 'ui:search_field': return 'input'
    case 'ui:label': case 'ui:paragraph': case 'ui:icon': return 'span'
    case 'ui:divider': return 'hr'
    default: return 'div'
  }
}

export const domBackend = {
  rootEl: null,
  _menu: null,
  make(kind) {
    const w = { dom: null, textTarget: null, inputTarget: null }
    if (kind === 'ui:checkbox') {
      const label = document.createElement('label')
      const input = document.createElement('input')
      input.type = 'checkbox'
      const span = document.createElement('span')
      label.append(input, span)
      Object.assign(w, { dom: label, textTarget: span, inputTarget: input })
      return w
    }
    const el = document.createElement(tagFor(kind))
    el.style.whiteSpace = 'nowrap'
    if (kind === 'ui:scroll') el.style.overflow = 'auto'
    if (el.tagName === 'INPUT') el.type = 'text'
    if (kind === 'ui:row_button') { el.setAttribute('role', 'button'); el.tabIndex = 0 }
    Object.assign(w, { dom: el, textTarget: el, inputTarget: el.tagName === 'INPUT' ? el : null })
    return w
  },
  onRetire(node, hooks) {
    setTimeout(() => hooks.retired?.(node), 200)
  },
  onMenu(pending, hooks, rootEl) {
    this._menu?.remove()
    const backdrop = document.createElement('div')
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:40'
    const menu = document.createElement('div')
    menu.style.cssText = `position:absolute;left:${pending.x}px;top:${pending.y}px;min-width:180px;z-index:41;background:#fff;color:#111;border:1px solid #d4d4d8;border-radius:8px;box-shadow:0 8px 24px #0004;padding:4px;font-size:13px`
    const close = () => { backdrop.remove(); menu.remove(); this._menu = null }
    backdrop.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) close() })
    const cleanId = (id) => id.startsWith('__on:') ? id.slice(5) : id.startsWith('__disabled:') ? id.slice(11) : id
    for (const it of pending.items) {
      const rawId = it.id
      if (rawId === '---') {
        const hr = document.createElement('hr')
        hr.style.cssText = 'border:0;border-top:1px solid #e4e4e7;margin:4px 2px'
        menu.append(hr)
        continue
      }
      if (rawId === '__end' || rawId === '__opens' || rawId === '__menu') continue
      const disabled = rawId.startsWith('__disabled:')
      const checked = rawId.startsWith('__on:')
      const b = document.createElement('button')
      b.textContent = (checked ? '✓ ' : '') + it.label
      b.disabled = disabled
      b.style.cssText = 'display:block;width:100%;text-align:left;background:none;border:0;padding:5px 8px;border-radius:5px;cursor:pointer;font:inherit;color:inherit'
      if (!disabled) b.addEventListener('click', () => { const id = cleanId(rawId); close(); hooks.choice(pending.node, id, pending.context) })
      menu.append(b)
    }
    backdrop.append(menu)
    ;(rootEl?.dom ?? document.body).append(backdrop)
    this._menu = backdrop
  },
  bind(w, node, kind, hooks) {
    const focusTarget = w.inputTarget ?? w.dom
    if (kind === 'ui:button' || kind === 'ui:row_button' || kind.startsWith('ui:text_field') || kind.startsWith('ui:search_field') || kind === 'ui:checkbox' || kind === 'ui:menu_button') {
      focusTarget.addEventListener('focusin', () => hooks.focus?.(node))
    }
    w.dom.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      const r = this.rootEl?.getBoundingClientRect()
      hooks.contextAsk?.(Math.round(e.clientX - (r?.left ?? 0)), Math.round(e.clientY - (r?.top ?? 0)))
    })
    if (kind === 'ui:checkbox') {
      w.inputTarget.addEventListener('change', () => hooks.bool(node, w.inputTarget.checked ? 1 : 0))
    } else if (kind.startsWith('ui:text_field') || kind.startsWith('ui:search_field')) {
      const input = w.inputTarget
      input.addEventListener('input', () => hooks.edit(node, input.value))
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') hooks.key(node, 'Enter') })
    } else if (kind === 'ui:button' || kind === 'ui:row_button' || kind === 'ui:menu_button') {
      w.dom.addEventListener('click', () => hooks.press(node))
    }
  },
  onFloat(node, hooks, el) {
    this._floatEl = el
    this._floatBackdrop?.remove()
    const backdrop = document.createElement('div')
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:30'
    backdrop.addEventListener('pointerdown', () => { backdrop.remove(); this._floatBackdrop = null; hooks.dismiss?.(node) })
    document.body.append(backdrop)
    this._floatBackdrop = backdrop
    const rec = this._lastFloatEl
  },
  attach(parent, child, before) {
    const b = before?.dom ?? null
    if (b && b.parentNode === parent.dom) parent.dom.insertBefore(child.dom, b)
    else parent.dom.appendChild(child.dom)
  },
  raise(w) { w.dom.parentNode?.appendChild(w.dom) },
  detach(w) {
    w.dom.remove()
    if (w === this._floatEl) { this._floatBackdrop?.remove(); this._floatBackdrop = null; this._floatEl = null }
  },
  styleOf(w) { return w.dom.style },
  setText(w, s) { (w.textTarget ?? w.dom).textContent = s },
  setValue(w, v) { if (w.inputTarget) w.inputTarget.value = v },
  getValue(w) { return w.inputTarget?.value ?? '' },
  setChecked(w, v) { if (w.inputTarget) w.inputTarget.checked = v },
  setDisabled(w, v) {
    if (w.inputTarget) w.inputTarget.disabled = v
    else if (w.dom.tagName === 'BUTTON') w.dom.disabled = v
  },
  setAttr(w, name, v) { (w.inputTarget ?? w.dom).setAttribute(name, v) },
  isFocused(w) { return document.activeElement === (w.inputTarget ?? w.dom) },
}
