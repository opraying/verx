// Films what moves on a page, frame by frame, and judges it. The clock is that of the film: each frame sets every animation a sixtieth of a second on, so that a busy machine makes the film slower and nothing else.
// What a script moves by itself from frame to frame, such as something in the hand, goes by the clock of the browser and is judged by its places alone.
import { sleep } from './browser.mjs'

/** In the page. */
function reel() {
  const STEP = 1000 / 60, ids = new WeakMap(), nodes = new Map(), names = [], twice = []
  // What is declared again is the same thing for the eye, though it is another element. Of two at once the later one has a number of its own.
  const idOf = e => {
    let i = ids.get(e)
    if (i !== undefined) return i
    const uid = e.dataset?.u, last = uid && nodes.get(uid)
    if (last && !last.e.isConnected) i = last.i
    else { i = names.length; names.push(null); if (last && last.e.checkVisibility({ opacityProperty: true })) twice.push([last.i, i]) }
    ids.set(e, i)
    if (uid) nodes.set(uid, { e, i })
    return i
  }
  const plain = r => Math.round(r * 100) / 100
  const own = e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())
  /** Whether it draws something itself. A box that only holds others may be anywhere. */
  const inks = (e, s) => own(e) || ['img', 'svg', 'canvas', 'video', 'input', 'textarea'].includes(e.localName) || s.backgroundImage !== 'none' || !/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor) || s.boxShadow !== 'none' || ['Top', 'Left', 'Right', 'Bottom'].some(k => parseFloat(s['border' + k + 'Width']))
  const nameOf = e => { const t = (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 28); return e.localName + (e.getAttribute('role') ? '[' + e.getAttribute('role') + ']' : '') + (t ? ' "' + t + '"' : '') }
  /** Where all is just now. Scale is what transforms make of it, so a text whose two sides differ is stretched. */
  const look = (root, most) => {
    const out = {}, seen = (e, up, o, cut, turned) => {
      if (Object.keys(out).length > most || e.localName === 'svg' && up !== null && !e.getClientRects().length) return
      const s = getComputedStyle(e)
      if (s.display === 'none') return
      const r = e.getBoundingClientRect(), a = o * Number(s.opacity), flying = e.hasAttribute('data-flying'), shown = s.visibility !== 'hidden' && !flying, id = idOf(e)
      names[id] ??= nameOf(e)
      const [w, h] = [e.offsetWidth ?? 0, e.offsetHeight ?? 0], bent = turned || s.rotate !== 'none' || /matrix\([^,]+, (?!0,)/.test(s.transform)
      // The sizes of a layout are whole points: less than one of them is no scale.
      const times = (now, laid) => !bent && laid > 3 && Math.abs(now - laid) > 1 ? plain(now / laid) : 1
      // What cuts off what is in it leaves less of that to be seen.
      const seenNow = s.overflow === 'visible' ? cut : { l: Math.max(cut.l, r.left), t: Math.max(cut.t, r.top), r: Math.min(cut.r, r.right), b: Math.min(cut.b, r.bottom) }
      const inside = r.right > cut.l + 1 && r.left < cut.r - 1 && r.bottom > cut.t + 1 && r.top < cut.b - 1
      if (s.display !== 'contents') out[id] = [plain(r.x), plain(r.y), plain(r.width), plain(r.height), plain(shown && inside ? a : 0), times(r.width, w), times(r.height, h), up, own(e) ? 1 : 0, e.closest('[data-leaving]') ? 1 : 0, e.closest('[data-flight]') ? 1 : 0, bent ? 1 : 0, inks(e, s) ? 1 : 0]
      // On its way out it takes neither room nor the pointer.
      if (e.hasAttribute('data-leaving') && !e.parentElement?.closest('[data-leaving]') && (!e.closest('[inert]') || !['absolute', 'fixed'].includes(s.position))) window.__reel?.grabs.add(id)
      if (!flying) for (const k of e.children) seen(k, id, a, seenNow, bent)
    }
    for (const e of root) seen(e, null, 1, { l: 0, t: 0, r: innerWidth, b: innerHeight }, false)
    return out
  }
  window.__reel = null
  window.__film = (root, { most = 700, stops = [], patience = 14, longest = 5000 } = {}) => {
    const held = new Map(), rootOf = () => [...document.querySelectorAll(root)]
    const f = window.__reel = { frames: [], waits: -1, go: -1, done: false, names, before: null, ended: null, played: {}, focus: [], scroll: [], twice, grabs: new Set(), still: null, loops: [] }
    let clock = 0, quiet = 0, at = 0
    // Each by itself: a dialog that comes brings one that scrolls, and that is nothing that has scrolled.
    const seen = new Map(), tops = () => [...[...document.querySelectorAll('.scroll, .overflow-auto')].map(e => [seen.get(e) ?? (seen.set(e, seen.size), seen.get(e)), e.scrollTop + '/' + e.scrollLeft]), ['page', String(scrollY)]]
    const adopt = () => {
      for (const a of document.getAnimations()) {
        if (held.has(a) || a.timeline !== document.timeline || a.playState !== 'running') continue
        const end = Number(a.effect?.getComputedTiming().endTime)
        const now = Number(a.currentTime ?? 0)
        a.pause(); a.currentTime = now
        held.set(a, { from: clock - now, end, last: false })
        const who = a.effect.target, kind = a.transitionProperty ?? a.animationName ?? [...new Set(a.effect.getKeyframes().flatMap(Object.keys))].filter(k => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)).sort().join('+')
        f.played[kind] = (f.played[kind] ?? 0) + 1
        if (who) { const id = idOf(who); if (end === Infinity) f.loops.push(id) }
      }
    }
    const step = () => {
      if (window.__reel !== f) return
      const stands = stops[at] !== undefined && clock >= stops[at]
      if (stands && f.waits < at) f.waits = at
      if (stands && f.go >= at) { at++; f.waits = -1 }
      const frozen = stops[at] !== undefined && clock >= stops[at]
      if (!frozen) {
        clock += STEP
        for (const [a, h] of held) {
          // The page took it away or put it at its end.
          if (a.playState !== 'paused') { held.delete(a); continue }
          const now = clock - h.from
          // Its last moment is a frame of its own: what moves after that did not end where it belongs.
          if (h.last) { a.finish(); held.delete(a) } else if (now >= h.end) { a.currentTime = Math.max(0, h.end - 0.001); h.last = true } else a.currentTime = now
        }
      }
      adopt()
      f.frames.push({ t: plain(clock), frozen, act: at, all: look(rootOf(), most) })
      f.focus.push(document.activeElement === document.body ? '' : nameOf(document.activeElement)); f.scroll.push(tops())
      quiet = [...held.values()].some(h => Number.isFinite(h.end)) || frozen || at < stops.length ? 0 : quiet + 1
      if (quiet > patience || clock > longest) {
        // What goes round and round goes on.
        for (const [a, h] of held) if (h.end === Infinity) a.play()
        f.done = true; f.ended = look(rootOf(), most)
        // Who had the focus and is still there has it, or another one does.
        f.lost = f.still !== document.body && f.still.isConnected && !f.still.closest('[inert]') && document.activeElement === document.body
        return
      }
      requestAnimationFrame(step)
    }
    twice.length = 0
    // What went round before stands from now on.
    adopt()
    f.before = look(rootOf(), most); f.still = document.activeElement
    f.focus.push(document.activeElement === document.body ? '' : nameOf(document.activeElement)); f.scroll.push(tops())
    requestAnimationFrame(step)
  }
}

export const REEL = '(' + reel + ')()'

/** Films `root`. `acts`: [milliseconds, what to do then], the first at 0; nothing goes on while that is done. `shots`: [milliseconds, file]. */
export async function film(b, root, acts, { most, shots = [], longest, patience } = {}) {
  if (!await b.js('!!window.__film')) await b.js(REEL)
  const all = [...acts, ...shots.map(([ms, file]) => [ms, () => b.shot(file)])].sort((x, y) => x[0] - y[0])
  await b.js(`window.__film(${JSON.stringify(root)}, ${JSON.stringify({ most, stops: all.map(a => a[0]), longest, patience })})`)
  for (const [i, [, act]] of all.entries()) {
    await b.until(`window.__reel.waits === ${i} || window.__reel.done`, 'the film at ' + all[i][0])
    await act()
    // What was done is on the page in the next frame but one.
    await b.js('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))))')
    await b.js(`window.__reel.go = ${i}`)
  }
  for (let i = 0; i < 1200 && !await b.js('window.__reel.done'); i++) await sleep(50)
  return b.js('(r => { window.__reel = null; return { frames: r.frames, names: r.names, before: r.before, ended: r.ended, played: r.played, focus: r.focus, scroll: r.scroll, twice: r.twice, grabs: [...r.grabs], loops: r.loops, lost: r.lost } })(window.__reel)')
}

/** Presses where something is just now, and does not wait until it stands. */
export async function tap(b, words) {
  const at = await b.js(`(e => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })(${words})`)
  if (!at) throw new Error('not there: ' + words)
  await b.mouse('mousePressed', ...at); await b.mouse('mouseReleased', ...at)
}

const [X, Y, WIDE, HIGH, SEEN, SX, SY, UP, WORDS, LEAVES, FLIES, BENT, INKS] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], FAR = 1.5
/** What is wrong in a film, in words. `bounces`: what goes past its place and comes back is meant to. `scrolls`: the page is meant to. `calm`: nothing is to move, for somebody who asked for that. */
export function judge(film, { bounces = false, scrolls = false, calm = false, skips = () => false } = {}) {
  const wrong = [], { frames, names, before, ended } = film, say = (kind, id, text, size = 0) => { if (!skips(names[id] ?? '', kind)) wrong.push({ kind, who: names[id], id, text, size }) }
  const ids = new Set(frames.flatMap(f => Object.keys(f.all)))
  const far = (a, b) => Math.max(Math.abs(a[X] - b[X]), Math.abs(a[Y] - b[Y]), Math.abs(a[X] + a[WIDE] - b[X] - b[WIDE]), Math.abs(a[Y] + a[HIGH] - b[Y] - b[HIGH]))
  // What goes round and round goes back as well.
  const loops = new Set(film.loops.map(String))
  for (const f of frames) for (const id of Object.keys(f.all)) if (loops.has(String(f.all[id][UP]))) loops.add(id)
  for (const id of ids) {
    if (loops.has(id)) continue
    const way = frames.map((f, i) => ({ i, f, at: f.all[id] })).filter(p => p.at)
    const shown = way.filter(p => p.at[SEEN] > 0.02)
    if (!shown.length) continue
    // While nothing goes on nothing may move: that is a jump as something begins, or as it is turned round.
    for (let k = 0; k < way.length; k++) {
      const p = way[k], was = k ? way[k - 1] : before[id] ? { at: before[id], f: { t: -1 } } : null
      if (!was || p.at[SEEN] < 0.02 || was.at[SEEN] < 0.02 || !p.f.frozen) continue
      const d = far(p.at, was.at)
      if (calm) continue
      if (d > FAR && p.at[INKS]) say('jumps', id, `by ${d.toFixed(1)} at ${p.f.t} ms, while nothing goes on`, d)
      if (Math.abs(p.at[SEEN] - was.at[SEEN]) > 0.06) say('flashes', id, `from ${was.at[SEEN]} to ${p.at[SEEN]} at ${p.f.t} ms`, 1)
    }
    // Between two frames of a movement no step is much longer than those beside it.
    const goes = way.filter(p => !p.f.frozen)
    // Of its first step nobody knows whether it goes on from something.
    for (let k = 2; k < goes.length; k++) {
      const [a, c] = [goes[k - 1], goes[k]]
      if (a.at[SEEN] < 0.02 || c.at[SEEN] < 0.02 || c.f.t - a.f.t > 17) continue
      // What an act did at once is a jump, and counted there.
      const d = far(way[way.indexOf(c) - 1].at, c.at), beside = Math.max(k > 1 ? far(goes[k - 2].at, a.at) : 0, k + 1 < goes.length ? far(c.at, goes[k + 1].at) : 0)
      if (calm) { if (d > FAR && a.f.act === c.f.act) say('moves', id, `${d.toFixed(1)} at ${c.f.t} ms, and nothing is to`, d); continue }
      if (d > 3 && d > beside * 3 + FAR) say('leaps', id, `${d.toFixed(1)} in one frame at ${c.f.t} ms, and ${beside.toFixed(1)} beside it`, d)
    }
    if (ended[id] && ended[id][SEEN] > 0.02) { const d = far(way.at(-1).at, ended[id]); if (d > FAR) say('ends', id, `${d.toFixed(1)} from where it belongs`, d) }
    for (const p of shown) if (p.at[WORDS] && Math.abs(p.at[SX] - p.at[SY]) * Math.min(p.at[WIDE], p.at[HIGH]) > 1.5) { say('stretched', id, `${p.at[SX]} by ${p.at[SY]} at ${p.f.t} ms`, Math.abs(p.at[SX] - p.at[SY])); break }
    // Turned round it goes on as fast as it was, and is slowed down from there.
    for (const [axis, what] of [[X, 'x'], [Y, 'y']]) for (let k = 2; k < way.length; k++) {
      const p = way[k]
      if (p.f.frozen || !way[k - 1].f.frozen || p.at[SEEN] < 0.02) continue
      let j = k - 1
      while (j > 0 && way[j].f.frozen) j--
      if (j < 1 || way[j - 1].f.frozen || way[j - 1].at[SEEN] < 0.02) continue
      const was = way[j].at[axis] - way[j - 1].at[axis], now = p.at[axis] - way[k - 1].at[axis]
      if (Math.abs(way.at(-1).at[axis] - way[k - 1].at[axis]) < 0.5 && Math.abs(now) < 0.5) continue
      // Its own force may do as much from one frame to the next.
      let most = 0
      for (let i = k + 1; i < way.length && !way[i].f.frozen; i++) most = Math.max(most, Math.abs(way[i].at[axis] - 2 * way[i - 1].at[axis] + way[i - 2].at[axis]))
      if (Math.abs(was) > 4 && Math.abs(now - was) > most * 1.5 + 2) say('stalls', id, `its ${what} went ${was.toFixed(1)} in a frame and then ${now.toFixed(1)}, at ${p.f.t} ms`, Math.abs(now - was))
    }
    // What is in a box that changes its size is on one way in it, from where it lay to where it is going to lie.
    if (!bounces) for (const [axis, side] of [[X, WIDE], [Y, HIGH]]) {
      const inside = way.flatMap(p => { const up = p.f.all[p.at[UP]]; return up && !up[BENT] && up[SX] === 1 && up[SY] === 1 && p.at[SEEN] > 0.02 ? [{ up: p.at[UP], at: p.at[axis] - up[axis], size: up[side], act: p.f.act }] : [] })
      const some = inside.filter(p => p.up === inside[0].up)
      if (some.length < 4 || Math.max(...some.map(p => p.size)) - Math.min(...some.map(p => p.size)) < 4 || new Set(some.map(p => p.act)).size > 2) continue
      const [from, to] = [some[0].at, some.at(-1).at], out = Math.max(...some.map(p => Math.max(Math.min(from, to) - p.at, p.at - Math.max(from, to))))
      if (out > FAR) say('swims', id, `${out.toFixed(1)} in a box that changes its size`, out)
    }
    // What is turned has a box around it that grows and shrinks though it does not.
    if (!bounces && !shown.some(p => p.at[BENT])) for (const [axis, what] of [[X, 'x'], [Y, 'y'], [WIDE, 'width'], [HIGH, 'height']]) {
      // It goes one way. One that is turned round may run on for a moment, with the speed it has, and then goes one way too.
      let turn = 0, extreme = shown[0].at[axis], back = 0, worst = 0, free = 0, rests = false, acts = 0
      for (const p of shown) {
        const now = p.at[axis]
        if (p.f.act !== acts) { acts = p.f.act; free = acts > 1 ? 1 : 0 }
        if (p.f.frozen) { rests = true; worst = Math.max(worst, back); back = 0; extreme = now; continue }
        rests = false
        const d = now - extreme
        if (!turn) { if (Math.abs(d) > 0.5) { turn = Math.sign(d); extreme = now } } else if (d * turn > 0) extreme = now
        else if (free && -d * turn > 0.5) { free = 0; turn = -turn; extreme = now } else if (-d * turn > back) back = -d * turn
      }
      worst = Math.max(worst, back)
      if (worst > FAR) say('goes back', id, `${worst.toFixed(1)} of its ${what}`, worst)
    }
  }
  for (const [a, c] of film.twice) if (frames.some(f => f.all[a]?.[SEEN] > 0.02 && f.all[c]?.[SEEN] > 0.02)) say('is there twice', c, 'while the first one is on its way out')
  for (const id of film.grabs) say('is in the way', id, 'though it goes')
  if (film.lost) wrong.push({ kind: 'lost', who: 'the focus', text: 'though what had it is still there', size: 1 })
  const places = new Map()
  for (const [who, place] of film.scroll.flat()) places.set(who, (places.get(who) ?? new Set()).add(place))
  for (const [who, all] of scrolls ? [] : places) if (all.size > 1) wrong.push({ kind: 'scrolls', who: who === 'page' ? 'the page' : `part ${who}`, text: [...all].slice(0, 3).join(' then '), size: 1 })
  return wrong
}
/** The outermost and largest of each kind, for what is in something that jumps does so too. */
export const told = wrong => { const by = new Map(); for (const w of wrong) { const l = by.get(w.kind) ?? []; l.push(w); by.set(w.kind, l) } return [...by].map(([k, l]) => `${k} (${l.length}): ${l.sort((a, b) => b.size - a.size).slice(0, 4).map(w => `${w.who} ${w.text}`).join(' | ')}`) }
