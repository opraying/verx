// What a node is in html: a tag, attributes, a text or children. The names of tags and attributes are only those written here. What the app says becomes a value.
import type { Asset, Medium } from './assets.ts'
import { num, svg } from './drawing.ts'
import { dragged, gripOf } from './drags.ts'
import { filmed, framed } from './embeds.ts'
import { isOwn } from './own.ts'
import { items, type Node, number, text } from './tree.ts'
import type { Place } from './style.ts'
import type { UiHostDrawing, UiHostMark } from './wire.gen.ts'

export type UiHostPixels = Extract<UiHostMark, { is: 'Pixels' }>

export interface Spec { tag: string, attrs: Record<string, string>, kids: Spec[], text?: string | undefined, uid?: bigint, node?: Node, /** What it says is in an element of its own, to be cut in the middle or at the start. */ cut?: boolean, /** Its class says how it goes. */ leaves?: boolean, /** It glides when it gets another place. */ glides?: boolean, /** It looks otherwise until it has been in sight. */ waits?: boolean, /** What is in it is not from here. */ foreign?: boolean, /** Lifted out of the page, as a dialog is. */ over?: boolean, place?: Place, /** The text area it lies beside a letter of: letters.ts. */ letterOf?: bigint, /** Popovers in it that lie beside what is outside of it, as nothing here has a box. */ adrift?: Spec[] }

export interface Context {
  drawings: Map<bigint, UiHostDrawing>
  /** The address of a picture in memory. */
  photo(number: bigint): string | null
  /** One that came with the app, by its source. */
  asset(source: string): Asset | null
  /** The film that came with the app, by the source of its node. */
  film(source: string): Medium | null
  /** The address of pixels in a drawing. */
  pixels(mark: UiHostPixels): string
  /** Where a link to it leads from this page. */
  href(to: string): string
  place: Place
  /** The place in a part with these names. */
  within(at: Place, names: string): Place
  /** What an element with these classes has in `class`. */
  worn(at: Place, classes: string): string
  leaves(at: Place, classes: string): boolean
  glides(at: Place, classes: string): boolean
  /** Whether a text with these classes is cut elsewhere than at its end. */
  cuts(at: Place, classes: string): boolean
  waits(at: Place, classes: string): boolean
  lift?(all: Spec[]): void
  /** It is within a paragraph, where html allows no blocks. */
  inText?: boolean
  /** The boxes for the text that is made next. */
  boxes?: Spec[] | undefined
  /** A text with boxes in it that may have only so many lines. */
  clamped(uid: bigint): void
  /** What is not shown yet, for the one who works on this. */
  skipped(what: string): void
  /** What the app asked for and does not get here. It is told once. */
  warns(why: string): void
}

const TAGS: Record<string, string> = {
  vstack: 'div', hstack: 'div', zstack: 'div', grid: 'div', spacer: 'div', scroll: 'div', popover: 'div', divider: 'hr', label: 'span', paragraph: 'p', image: 'img',
  button: 'button', row_button: 'button', link: 'a', form: 'form', text_field: 'input', search_field: 'input', checkbox: 'input', switch: 'input', slider: 'input', text_area: 'textarea', progress: 'progress', menu_button: 'button', segmented: 'div', web_page: 'iframe', film: 'video', gpu: 'canvas',
  'heading:1': 'h1', 'heading:2': 'h2', 'heading:3': 'h3', 'heading:4': 'h4', 'heading:5': 'h5', 'heading:6': 'h6',
  'landmark:main': 'main', 'landmark:nav': 'nav', 'landmark:header': 'header', 'landmark:footer': 'footer', 'landmark:aside': 'aside', 'landmark:section': 'section', 'landmark:article': 'article', 'landmark:search': 'search',
}
const ROLES = new Set('alert alertdialog application article banner cell checkbox columnheader combobox complementary contentinfo dialog feed figure form grid gridcell group heading img link list listbox listitem log main menu menubar menuitem menuitemcheckbox menuitemradio meter navigation none note option presentation progressbar radio radiogroup region row rowgroup rowheader scrollbar search searchbox separator slider spinbutton status switch tab table tablist tabpanel term textbox timer toolbar tooltip tree treegrid treeitem'.split(' '))
/** What stands for a number. */
const RANGES = new Set(['slider', 'spinbutton', 'meter', 'progressbar', 'scrollbar', 'separator'])
/** What a button may hold in html: no blocks, and nothing that is pressed itself. */
const PHRASE = new Set(['span', 'svg', 'img', 'progress', 'video', 'canvas'])

/** An address a link may lead to: none that runs something, and none of another page that looks like one here. Browsers leave out blanks and control signs inside of a scheme, so they go first. */
export function safeUrl(address: string): string | null {
  const url = address.replace(/[\u0000-\u0020\u007f-\u009f]/g, '')
  const scheme = /^([^/?#:]*):/.exec(url)?.[1]
  if (scheme !== undefined && !/^(https?|mailto|tel)$/i.test(scheme)) return null
  return url.startsWith('//') || url.includes('\\') ? null : url
}

/** All of a page: what is lifted out of its place, as a dialog is, comes after the rest. */
export function page(n: Node, c: Context): Spec[] {
  const over: Spec[] = []
  const all = elements(n, { ...c, lift: s => over.push(...s) })
  // Nobody gets behind a dialog, neither with Tab nor with a pointer.
  const last = over.findLastIndex(s => s.node?.props.__modal === true)
  if (last >= 0) for (const s of [...all, ...over.slice(0, last)]) s.attrs.inert = ''
  return [...all, ...over]
}

const PRESSED = new Set(['button', 'row_button', 'link', 'text_field', 'search_field', 'text_area', 'checkbox', 'switch', 'slider', 'menu_button', 'segmented', 'popover', 'web_page'])
/** Whether something in it is pressed by itself: html allows no such thing in a button. */
const holds = (n: Node): boolean => n.kids.some(k => k.portal === null && (PRESSED.has(k.kind) || isOwn(k.kind) || holds(k)))

function elements(n: Node, c: Context, pressed = false): Spec[] {
  if (n.portal !== null) { const all = elements({ ...n, portal: null }, c); for (const s of all) s.over = true; c.lift?.(all); return [] }
  if (n.kind === 'fragment' || n.kind === 'root') return n.kids.flatMap(k => elements(k, c, pressed))
  const p = n.props, a: Record<string, string> = {}
  if (p.theme !== undefined) c = { ...c, place: c.within(c.place, text(p.theme)) }
  const spec: Spec = { tag: TAGS[n.kind] ?? 'div', attrs: a, kids: [], uid: n.uid, node: n, place: c.place }
  if (p.theme !== undefined && c.place.part) { a['data-part'] = String(c.place.part); if (c.place.dark !== null) a['data-tone'] = c.place.dark ? 'dark' : 'light' }
  if (c.leaves(c.place, text(p.class))) spec.leaves = true
  if (c.glides(c.place, text(p.class))) spec.glides = true
  if (c.waits(c.place, text(p.class))) spec.waits = true
  if (n.kind === 'canvas') { drawing(n, c, spec); return [spec] }
  if (isOwn(n.kind)) spec.foreign = true
  else if (!TAGS[n.kind]) c.skipped(`a ${n.kind}`)
  const loose = spec.tag === 'button' && holds(n)
  if (loose) spec.tag = 'div'
  if (pressed && !PHRASE.has(spec.tag)) spec.tag = 'span'
  const block = c.inText && !PHRASING.has(spec.tag) ? spec.tag : null
  if (block) spec.tag = 'span'
  const tag = spec.tag
  a.class = `${spec.foreign ? 'own' : n.kind.replace(/[^a-z0-9]/g, '-')} ${c.worn(c.place, text(p.class))}`.trimEnd()
  common(n, a, tag)
  if (block) saidBy(block, a)

  if (loose) { a.role ??= 'button'; if (!p.disabled) a.tabindex ??= '0' }
  if (tag === 'button') { a.type = 'button'; if (p.disabled) a.disabled = '' }
  if (tag === 'a') { const to = safeUrl(text(p.value) || text(p.source)); if (to) { a.href = c.href(to); a.rel = 'noopener noreferrer'; if (p.__current && to.includes('#')) a['aria-current'] = 'location' } }
  if (tag === 'input') input(n, a)
  if (tag === 'textarea') { a.value = text(p.value); a.placeholder = text(p.placeholder); a.rows = num(number(p.__rows) || 3); if (p.disabled) a.disabled = ''; if (p.__read_only) a.readonly = '' }
  if (tag === 'progress' && !p.indeterminate) { a.value = num(number(p.num_value)); a.max = num(number(p.max) || 1) }
  if (n.kind === 'menu_button') a['aria-haspopup'] = 'menu'
  if (n.kind === 'segmented') { a.role ??= 'radiogroup'; spec.kids = segments(n); return [spec] }
  if (tag === 'img') {
    const own = p.photo === undefined ? c.asset(text(p.image_source)) : null
    if (own) {
      a['data-asset'] = ''
      style(a, `--asset-w:${num(own.width)};--asset-h:${num(own.height)}`)
      if (own.srcset) a.srcset = own.srcset
    }
    const from = own ? own.src : typeof p.photo === 'number' || typeof p.photo === 'bigint' ? c.photo(BigInt(p.photo)) : /^(https?|data:image\/(png|jpeg|gif|webp|avif)[;,])/i.test(text(p.image_source)) ? text(p.image_source) : null
    if (from) {
      // Another site is not told which page shows its picture.
      if (from === text(p.image_source)) a.referrerpolicy = 'no-referrer'
      a.src = from
    } else if (p.image_source) c.skipped(`the picture ${text(p.image_source).slice(0, 60)}`)
    a.alt = text(p['aria-label'])
    return [spec]
  }
  if (tag === 'iframe') {
    // Every other host says so too, for an app that it does not trust: `Scene.talk`.
    if (p.talks) c.warns('u.talks does nothing in a browser: an app in a guest does not talk with web pages')
    Object.assign(a, framed(text(p.source))); a.title = text(p['aria-label'])
    return [spec]
  }
  if (tag === 'video') {
    const own = c.film(text(p.source)), from = own ? own.src : filmed(text(p.source))
    if (from) a.src = from
    else if (text(p.source).startsWith('aasset:')) c.skipped(`the film ${text(p.source).slice(1, 60)}`)
    if (own) { a['data-asset'] = ''; style(a, `--asset-w:${num(own.width)};--asset-h:${num(own.height)}`) }
    // How large and how long one of the app is stands in its list, so nothing of it is fetched before somebody plays it.
    a.playsinline = ''; a.preload = own ? 'none' : 'metadata'
    if (p.__muted === true) a.muted = ''
    if (p.__looping === true) a.loop = ''
    return [spec]
  }
  if (tag === 'input' || tag === 'textarea' || spec.foreign) return [spec]
  // One of 0 has a length too: without any it would grow.
  if (n.kind === 'spacer' && p.num_value !== undefined) a.style = `flex:0 0 ${num(number(p.num_value))}px`
  if (n.kind === 'popover') popover(n, a)
  if (p.runs !== undefined) spec.kids = runs(n, c)
  else if (p.text !== undefined || p.title !== undefined) { spec.text = text(p.text) || text(p.title); if (c.cuts(c.place, text(p.class))) cut(spec) }

  const within = pressed || tag === 'button', boxed = n.kids.filter(k => k.props.in_text !== undefined)
  // Html ends a paragraph where a block begins, so there is none in the boxes of a text.
  const boxes = boxed.length ? boxed.flatMap(k => elements(k, { ...c, inText: true, boxes: undefined }, within)) : undefined
  if (boxes) c = { ...c, boxes }
  // The words of a link have the focus themselves here.
  for (const k of n.kids) if (k.props.in_link === undefined && (!boxes || k.props.in_text === undefined)) spec.kids.push(...elements(k, c, within))
  if (boxes?.length) c.skipped('a box that its text has no room for')
  if (n.props.marks === undefined) carried(n, a)
  const mark = n.kids.find(k => k.props.marks !== undefined)
  if (mark) lead(mark, chosen(n), spec.kids)
  // One that has the one before it for its head is called so.
  spec.kids.forEach((s, i) => {
    const head = spec.kids[i - 1]
    if (!s.node?.props.__headed || !s.uid || !head?.uid) return
    head.attrs.id ??= `h${head.uid.toString(36)}`
    head.attrs['aria-controls'] = s.attrs.id ??= `h${s.uid.toString(36)}`
    s.attrs['aria-labelledby'] = head.attrs.id
  })
  // A popover belongs to the last thing before it, or to what it is in.
  let before: Spec | undefined
  for (const s of spec.kids) {
    const beside = s.node?.kind === 'popover' ? [s] : s.adrift ?? []
    if (beside.length) {
      const to = (before && boxOf(before)) ?? (boxless(spec) ? undefined : spec)
      if (to) for (const p of beside) moor(p, to)
      else spec.adrift = [...spec.adrift ?? [], ...beside]
    }
    if (s.node?.kind !== 'popover' && s.uid && boxOf(s)) before = s
  }
  return [spec]
}

/** Its text is cut in the middle or at the start: `.cut` in ui/html/sheets.blood. */
function cut(s: Spec) {
  const whole = s.text
  if (!whole) return
  s.text = undefined
  s.cut = true
  s.kids = [{ tag: 'span', attrs: { class: 'cut' }, kids: [{ tag: 'span', attrs: { class: 'cut-text', dir: 'auto', 'data-whole': whole }, kids: [], text: whole }] }]
}

/** `contents`: only what is in it is laid out. Nothing can lie beside such an element, for it is nowhere. */
const boxless = (s: Spec): boolean => /(^|[\s:])contents(\s|$)/.test(text(s.node?.props.class))
/** It, or the first in it that has a box. */
function boxOf(s: Spec): Spec | undefined {
  if (!boxless(s)) return s
  for (const k of s.kids) { const found = k.uid && k.node?.kind !== 'popover' ? boxOf(k) : undefined; if (found) return found }
  return undefined
}
/** The field keeps the focus while the arrows go through the list, so a screen reader hears from the field which one it is. */
function leads(list: Spec, field: Spec) {
  const id = (s: Spec) => s.attrs.id ??= `h${s.uid!.toString(36)}`, lit = litIn(list)
  field.attrs['aria-autocomplete'] = 'list'
  field.attrs['aria-controls'] = id(list)
  if (lit) field.attrs['aria-activedescendant'] = id(lit)
}
function litIn(s: Spec): Spec | undefined {
  for (const k of s.kids) { if (k.uid && k.node?.props.chosen) return k; const found = litIn(k); if (found) return found }
  return undefined
}
function moor(popover: Spec, to: Spec) {
  // Beside one letter of it, where letters.ts puts something to lie beside.
  if (popover.node?.props.__drag_image) return
  if (popover.node?.props.__at_letter !== undefined && (to.tag === 'textarea' || to.tag === 'input')) { popover.letterOf = to.uid; leads(popover, to); popover.attrs.style = `position-anchor:--l${popover.uid!.toString(36)};${popover.attrs.style}`; return }
  const anchor = `--a${to.uid!.toString(36)}`
  if (!to.attrs.style?.includes(anchor)) name(to.attrs, anchor)
  popover.attrs.style = `position-anchor:${anchor};${popover.attrs.style}`
}

const style = (a: Record<string, string>, more: string) => { a.style = a.style ? `${a.style};${more}` : more }
/** An element may be what several others lie beside. */
function name(a: Record<string, string>, of: string) {
  const had = /anchor-name:([^;]*)/.exec(a.style ?? '')
  if (had) a.style = a.style!.replace(had[0], `${had[0]},${of}`)
  else style(a, `anchor-name:${of}`)
}

/** The first one that is chosen. One in a part with a mark of its own is for that. */
function chosen(n: Node): Node | undefined {
  for (const k of n.kids) {
    if (k.kind === 'popover') continue
    if (k.props.chosen) return k
    if (k.kids.some(x => x.props.marks !== undefined)) continue
    const found = chosen(k)
    if (found) return found
  }
  return undefined
}

function hand(n: Node): [string, string] | null {
  const [how, x, y] = text(n.props.carried).split(' ')
  return how === 'at' ? [num(Number(x)), num(Number(y))] : null
}
/** In the hand it is where the hand is; let go, it goes home as its class says. */
function carried(n: Node, a: Record<string, string>) {
  const h = hand(n)
  if (h) style(a, `left:${h[0]}px;top:${h[1]}px;transition-property:none`)
}

/** A mark lies on what is chosen. The browser keeps it there, and `Moves` has it glide when another one is. */
function lead(mark: Node, to: Node | undefined, among: Spec[]) {
  const find = (all: Spec[], uid: bigint): Spec | undefined => { for (const s of all) { if (s.uid === uid) return s; const f = find(s.kids, uid); if (f) return f } return undefined }
  const m = find(among, mark.uid), on = to && find(among, to.uid), t = on && boxOf(on)
  if (!m) return
  if (!t) { style(m.attrs, 'position:absolute;visibility:hidden'); return }
  const anchor = `--m${t.uid!.toString(36)}`, way = text(mark.props.marks), h = hand(mark), at = (side: string, by: string | undefined) => by ? `calc(anchor(${side}) + ${by}px)` : `anchor(${side})`
  name(t.attrs, anchor)
  style(m.attrs, `position:absolute;position-anchor:${anchor}`)
  if (way !== 'y') style(m.attrs, `left:${at('left', h?.[0])};right:auto;width:anchor-size(width)`)
  if (way !== 'x') style(m.attrs, `top:${at('top', h?.[1])};bottom:auto;height:anchor-size(height)`)
  if (h) style(m.attrs, 'transition-property:none')
}

/** Names that the page itself has for elements of its own. */
const OURS = ['app', 'whole', 'told', 'ended']
/** Whether a name is one that `#name` in an address can lead to: `is_place` in ui/html/element.blood. */
const isPlace = (id: string): boolean => id !== '' && !/\s/.test(id) && !OURS.includes(id)

function common(n: Node, a: Record<string, string>, tag: string) {
  const p = n.props
  if (n.uid) a['data-u'] = n.uid.toString(36)
  const id = text(p.id)
  if (isPlace(id)) a.id = id
  if (p['aria-label']) a['aria-label'] = text(p['aria-label'])
  if (p.testid) a['data-testid'] = text(p.testid)
  if (p.vertical === true) a['aria-orientation'] = 'vertical'
  if (p.sticky === true) a['data-sticky'] = ''
  const grip = gripOf(n)
  if (grip) a['data-drag'] = dragged(grip)
  if (Number(p.events ?? 0) & 16) a['data-points'] = ''
  if (p.led !== undefined) a['data-page'] = ''
  const done = text(p.__edges_done), high = Number(text(p.__covered))
  if (done.includes('k')) style(a, '--safe-bottom:env(safe-area-inset-bottom, 0px)')
  for (const [side, of] of [['t', 'top'], ['b', 'bottom'], ['s', 'left'], ['e', 'right']]) if (done.includes(side!)) style(a, `--safe-${of}:0px`)
  if (high > 0) style(a, `--safe-top:${num(high)}px`)
  if (p.tooltip) a.title = text(p.tooltip)
  const role = text(p.role)
  if (ROLES.has(role)) a.role = role
  if (role === 'radio' || role === 'checkbox' || role === 'switch' || role === 'menuitemradio' || role === 'menuitemcheckbox') a['aria-checked'] = p.indeterminate ? 'mixed' : String(p.checked === true)
  if (role === 'tab' || role === 'option' || role === 'treeitem' || role === 'row' || role === 'gridcell') a['aria-selected'] = String(p.selected === true || p.checked === true || p.chosen === true)
  if (RANGES.has(role) && p.num_value !== undefined && tag !== 'input' && tag !== 'progress') {
    a['aria-valuemin'] = num(number(p.min)); a['aria-valuemax'] = num(number(p.max)); a['aria-valuenow'] = num(number(p.num_value))
    if (p.__value_said) a['aria-valuetext'] = text(p.__value_said)
  }
  if (n.kind === 'glass' && text(p.__glass).startsWith('clear')) a['data-clear'] = ''
  if (p.__unheard) a['aria-hidden'] = 'true'
  if (typeof p.__expanded === 'boolean') a['aria-expanded'] = String(p.__expanded)
  if (p.__opens_dialog) a['aria-haspopup'] = 'dialog'
  if (typeof p.__pressed === 'boolean') a['aria-pressed'] = String(p.__pressed)
  if (p.__wrong) { a['aria-invalid'] = 'true'; a['aria-description'] = text(p.__wrong) }
  if (p.__current) a['aria-current'] = 'page'
  if (p.__sorted) a['aria-sort'] = text(p.__sorted)
  for (const s of ['checked', 'disabled', 'indeterminate', 'open'] as const) if (p[s] === true) a[`data-${s}`] = ''
  if (p.selected) a['data-selected'] = ''
  if (p.disabled && tag !== 'button') a['aria-disabled'] = 'true'
  if (p.__modal) a['aria-modal'] = 'true'
  const place = text(p.__place).split(' ')
  if (place.length === 3 && place[2] === '0') a['aria-rowindex'] = place[0]!
  else if (place.length >= 2) { a['aria-posinset'] = num(Number(place[0])); a['aria-setsize'] = num(Number(place[1])) }
  if (place.length === 3 && place[2] !== '0') a['aria-level'] = place[2]!
  const stop = /(?:^|\s)tabindex-\[(-?\d+)\]/.exec(text(p.class))
  if (stop) a.tabindex = stop[1]!
  else if (n.tab !== null) a.tabindex = String(n.tab)
}

function input(n: Node, a: Record<string, string>) {
  const p = n.props, [keys, enter, capitals, corrects, fills] = text(p.__typing).split(';')
  a.type = n.kind === 'checkbox' || n.kind === 'switch' ? 'checkbox' : n.kind === 'slider' ? 'range' : p.__secure ? 'password' : n.kind === 'search_field' || keys === 'search' ? 'search' : 'text'
  if (p.disabled) a.disabled = ''
  if (a.type === 'checkbox') { if (n.kind === 'switch') a.role = 'switch'; if (p.checked) a.checked = ''; return }
  if (a.type === 'range') { a.min = num(number(p.min)); a.max = num(number(p.max)); a.step = p.step ? num(number(p.step)) : 'any'; a.value = num(number(p.num_value)); return }
  a.value = text(p.value)
  if (p.__read_only) a.readonly = ''
  if (p.placeholder) a.placeholder = text(p.placeholder)
  if (keys && keys !== 'text') a.inputmode = keys
  if (enter && enter !== 'enter') a.enterkeyhint = enter
  if (capitals) a.autocapitalize = capitals
  if (corrects) { a.autocorrect = corrects; a.spellcheck = String(corrects === 'on') }
  a.autocomplete = fills || 'off'
}

/** One of a few. Tab stops at the one that is chosen, and the arrows go on from there: `Events`. */
function segments(n: Node): Spec[] {
  const all = items(n.props.items), on = Math.max(all.findIndex(([id]) => id === text(n.props.selected)), 0)
  return all.map(([id, label], i) => ({
    tag: 'button', kids: [], text: label,
    attrs: { type: 'button', role: 'radio', 'aria-checked': String(id === text(n.props.selected)), 'data-choice': id, tabindex: i === on ? '0' : '-1', ...(n.props.disabled ? { disabled: '' } : {}) },
  }))
}

/** What html may have within a paragraph. */
const PHRASING = new Set(['span', 'svg', 'img', 'progress', 'video', 'canvas', 'button', 'a', 'input', 'textarea', 'iframe'])
const SAID: Record<string, string> = { hr: 'separator', main: 'main', nav: 'navigation', aside: 'complementary', article: 'article', form: 'form', search: 'search' }
/** What the tag would have said to whoever has the page read aloud. */
function saidBy(tag: string, a: Record<string, string>) {
  if (/^h\d$/.test(tag)) { a.role ??= 'heading'; a['aria-level'] ??= tag[1]! } else if (SAID[tag]) a.role ??= SAID[tag]
  else if (tag === 'section' && a['aria-label']) a.role ??= 'region'
}
/** `BOX` of ui/engine/host/boxes.blood: a part of a text that is a box, and how that stands in its line. */
const BOX = '\ufffc'
export const inLine = (classes: string): string => classes.startsWith(BOX) ? classes.replaceAll(BOX, '').trim() : classes

/** Parts of a text with classes of their own; some lead somewhere. */
function runs(n: Node, c: Context): Spec[] {
  const links = new Map(items(n.props.links))
  if (c.boxes?.length && /(^|[\s:])(line-clamp-|truncate)/.test(text(n.props.class))) c.clamped(n.uid)
  if (c.cuts(c.place, text(n.props.class))) c.skipped('the middle or the start of a text that has parts: it is cut at its end')
  return items(n.props.runs).flatMap(([classes, words], i) => {
    if (classes.startsWith(BOX)) {
      const box = c.boxes?.shift()
      if (!box) { c.skipped('a box of a text that is not there'); return [] }
      box.attrs.class = `${box.attrs.class} in-text ${c.worn(c.place, inLine(classes))}`.trimEnd()
      return [box]
    }
    const to = links.get(String(i)), href = to === undefined ? null : safeUrl(to)
    const attrs: Record<string, string> = { class: c.worn(c.place, classes) }
    if (to !== undefined) attrs['data-link'] = to
    if (href) { attrs.href = c.href(href); attrs.rel = 'noopener noreferrer' }
    // Without an address it is no link to a browser.
    else if (to !== undefined) { attrs.role = 'link'; attrs.tabindex = '0' }
    return [{ tag: to === undefined ? 'span' : 'a', attrs, kids: [], text: words }]
  })
}

const SIDES = [['bottom', 'x'], ['top', 'x'], ['left', 'y'], ['right', 'y']] as const
/** The browser puts it beside what it belongs to, and on the other side only where it does not fit. */
function popover(n: Node, a: Record<string, string>) {
  // It lies by the pointer: carries.ts.
  if (n.props.__drag_image) { a.popover = 'manual'; a.style = 'position:fixed;inset:0 auto auto 0;margin:0;pointer-events:none'; return }
  const packed = number(n.props.placement), [side, along] = SIDES[Math.floor(packed / 3)] ?? SIDES[0], align = packed % 3
  const spans = along === 'x' ? ['span-self-x-end', 'span-all', 'span-self-x-start'] : ['span-bottom', 'span-all', 'span-top'], flips = along === 'x' ? 'flip-block' : 'flip-inline'
  // A place where it is too wide counts as one where it does not fit, above as below: then it lies at the edge of the window, on the side where it is not too high (ui/html/sheets.blood). It stays 8 pixels from that edge as in
  // the windows of the systems, and lies by it only where there is no room for them. As many for each: Chrome 148 stands still for good if the list gets shorter while one behind its new end is in use.
  const to = ['end', 'middle', 'start'][align], room = ['0 8px', '8px', '8px 0'][align], back = { bottom: 'top', top: 'bottom', left: 'right', right: 'left' }[side]
  a.popover = 'manual'
  const quiet = n.props.hint ? ';pointer-events:none' : ''
  a.style = `position-area:${side} ${spans[align]};margin-${back}:${num(number(n.props.gap))}px;margin-${side}:8px;margin-${along === 'x' ? 'inline' : 'block'}:${room};position-try-fallbacks:${flips}, --at-${side}-${to}, ${flips} --at-${side}-${to}, --by-${side}-${to}, ${flips} --by-${side}-${to}${quiet}`
}

function drawing(n: Node, c: Context, spec: Spec) {
  spec.tag = 'svg'
  const d = n.props.drawing === undefined ? undefined : c.drawings.get(BigInt(number(n.props.drawing)))
  common(n, spec.attrs, 'svg')
  spec.attrs.class = `canvas ${c.worn(c.place, text(n.props.class))}`.trimEnd()
  if (!n.props['aria-label']) spec.attrs['aria-hidden'] = 'true'
  else spec.attrs.role = 'img'
  if (!d) return
  const drawn = svg(d, `d${n.uid.toString(36)}`, c.pixels)
  if (drawn.box) spec.attrs.viewBox = `0 0 ${num(drawn.box[0])} ${num(drawn.box[1])}`
  spec.kids = drawn.kids
}
