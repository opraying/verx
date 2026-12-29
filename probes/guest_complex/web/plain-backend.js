// Native-process backend for the shared materializer: elements are plain
// objects forming the same tree the DOM backend builds in the browser.

function tagFor(kind) {
  if (kind.startsWith('ui:heading:')) return `h${Math.min(6, Math.max(1, Number(kind.split(':').pop()) || 1))}`
  switch (kind) {
    case 'ui:button': case 'ui:row_button': case 'ui:menu_button': return 'button'
    case 'ui:text_field': case 'ui:search_field': return 'input'
    case 'ui:label': case 'ui:paragraph': case 'ui:icon': return 'span'
    case 'ui:divider': return 'hr'
    default: return 'div'
  }
}

function plain(tag) {
  return { tag, style: {}, text: '', value: '', checked: false, disabled: false, children: [], parent: null }
}

export const plainBackend = {
  make(kind) {
    const w = { el: null, textTarget: null, inputTarget: null }
    if (kind === 'ui:checkbox') {
      const label = plain('label')
      const input = plain('input')
      const span = plain('span')
      label.children = [input, span]
      input.parent = label
      span.parent = label
      Object.assign(w, { el: label, textTarget: span, inputTarget: input })
      return w
    }
    const el = plain(tagFor(kind))
    Object.assign(w, { el, textTarget: el, inputTarget: el.tag === 'input' ? el : null })
    return w
  },
  bind() {},
  attach(parent, child, before) {
    Tree.detachPlain(child.el)
    child.el.parent = parent.el
    if (before) {
      const i = parent.el.children.indexOf(before.el)
      if (i >= 0) { parent.el.children.splice(i, 0, child.el); return }
    }
    parent.el.children.push(child.el)
  },
  raise(w) {
    const p = w.el.parent
    if (!p) return
    Tree.detachPlain(w.el)
    w.el.parent = p
    p.children.push(w.el)
  },
  detach(w) { Tree.detachPlain(w.el) },
  styleOf(w) { return w.el.style },
  setText(w, s) { (w.textTarget ?? w.el).text = s },
  setValue(w, v) { if (w.inputTarget) w.inputTarget.value = v },
  getValue(w) { return w.inputTarget?.value ?? '' },
  setChecked(w, v) { if (w.inputTarget) w.inputTarget.checked = v },
  setDisabled(w, v) {
    if (w.inputTarget) w.inputTarget.disabled = v
    w.el.disabled = v
  },
  setAttr(w, name, v) { (w.inputTarget ?? w.el)[name] = v },
  isFocused() { return false },
}

const Tree = {
  detachPlain(el) {
    const p = el.parent
    if (p) p.children = p.children.filter((c) => c !== el)
    el.parent = null
  },
}

export function printTree(wrapper, indent = '') {
  const el = wrapper.el ?? wrapper
  const bits = [`${indent}${el.tag}`]
  if (el.text) bits.push(JSON.stringify(el.text))
  if (el.tag === 'input' && el.value) bits.push(`value=${JSON.stringify(el.value)}`)
  if (el.checked) bits.push('checked')
  if (el.disabled) bits.push('disabled')
  const st = el.style
  if (st.left !== undefined) bits.push(`@${st.left},${st.top} ${st.width}x${st.height}`)
  console.log(bits.join(' '))
  for (const c of el.children) printTree(c, indent + '  ')
}
