// What a browser places by something else is where `moors.ts` puts it for one that cannot, with the gallery: `scripts/web.py test`. Arguments: the address, and a folder.
import assert from 'node:assert/strict'
import { helpers, open, run, sleep } from './browser.mjs'

const [url, folder] = process.argv.slice(2), b = await open(url, folder), { button } = helpers(b)
/** Where all of them are, as the browser has it and then as we do. */
const both = `(() => {
  const { page } = ui_web, specs = e => page.dom.specOf(e), can = CSS.supports, lies = e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(n => Math.round(n * 10) / 10) }
  const all = [...page.dom.at.values()].filter(e => e.isConnected && /(^|;)position-anchor:/.test(specs(e)?.attrs.style ?? '') && e.checkVisibility()), was = all.map(e => e.getAttribute('style'))
  // On its way it is between two places.
  const still = () => { for (const a of document.getAnimations()) if (a.effect.getComputedTiming().endTime !== Infinity) a.finish() }
  still()
  const theirs = all.map(lies)
  CSS.supports = (...a) => !String(a[0]).includes('position-area') && can.apply(CSS, a)
  page.moors.look(page.dom.at, specs)
  still()
  /** Of a popover: whether it fits on the side it asks for, whether it is there, and whether there is more room on the other. */
  const chose = (e, [x, y, w, h]) => {
    const s = specs(e).attrs.style, side = /position-area:(\\w+)/.exec(s)?.[1], to = document.querySelector('[data-u="' + /position-anchor:--a(\\w+)/.exec(s)?.[1] + '"]')
    if (!e.hasAttribute('popover') || !to) return null
    const a = to.getBoundingClientRect(), gap = parseFloat(/margin-\\w+:(-?[\\d.]+)px/.exec(s)?.[1] ?? '0'), room = { top: a.top, bottom: innerHeight - a.bottom, left: a.left, right: innerWidth - a.right }, other = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[side]
    return { fits: room[side] - gap - 8 >= (side === 'top' || side === 'bottom' ? h : w), there: { top: y + h <= a.top + 1, bottom: y >= a.bottom - 1, left: x + w <= a.left + 1, right: x >= a.right - 1 }[side], more: room[other] > room[side] }
  }
  const ours = all.map(lies), by = all.map(e => /^-?[\\d.]+px$/.test(e.style.left + e.style.top) || (/^-?[\\d.]+px$/.test(e.style.left) && /^-?[\\d.]+px$/.test(e.style.top)))
  CSS.supports = can
  all.forEach((e, i) => e.setAttribute('style', was[i]))
  page.moors.look(page.dom.at, specs)
  return all.map((e, i) => ({ what: specs(e).attrs.style.slice(0, 160), theirs: theirs[i], ours: ours[i], by: by[i], popover: e.hasAttribute('popover'), tries: /position-try-fallbacks:([^;]*)/.exec(specs(e).attrs.style)?.[1].split(',').length, chose: chose(e, theirs[i]) }))
})()`
let asked = 0
const same = all => {
  for (const x of all) assert.ok(x.by, 'not placed by us: ' + x.what)
  // Chrome 148 stands still for good where the list of places gets shorter while one behind its new end is in use, so all are as long.
  for (const x of all) if (x.popover) assert.equal(x.tries, 5, x.what)
  const bad = all.filter(x => x.theirs.some((n, i) => Math.abs(n - x.ours[i]) > 1.5))
  assert.equal(bad.length, 0, JSON.stringify(bad.slice(0, 4)))
  for (const { what, chose } of all) if (chose?.fits) { assert.ok(chose.there, 'not on the side it asks for, though it fits: ' + what); if (chose.more) asked++ }
  return all.filter(x => x.popover).length
}
const to = async path => { await b.tell('Page.navigate', { url: new URL(path, url).href }); await b.until('window.ui_web?.page.tree', path); await sleep(500) }
/** The button of a menu or a popover, near each edge of the window. */
const openers = "[...document.querySelectorAll('#app [aria-haspopup], #app [aria-expanded=false]')].filter(e => e.checkVisibility())"

const tests = {}
const pages = ['menu', 'select', 'date-picker', 'color-picker']
for (const path of pages) tests[`${path}: each is where the browser has it`] = async () => {
  let seen = 0
  for (const size of [{ width: 1200, height: 800 }, { width: 390, height: 640 }]) {
    // The pages were written for a wide window, so each is opened in one and made narrow then.
    await b.tell('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 2, mobile: false })
    await to(path)
    await b.tell('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 2, mobile: false })
    await sleep(500)
    const many = Math.min(16, await b.js(openers + '.length'))
    seen += same(await b.js(both))
    for (let i = 0; i < many; i++) {
      await b.press(`${openers}[${i}]`).catch(() => {})
      await sleep(350)
      seen += same(await b.js(both))
      await b.tell('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
      await b.tell('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
      await sleep(300)
    }
  }
  assert.ok(seen > 2, `only ${seen} opened`)
  console.log(`     ${seen} popovers`)
}
tests['it is on the side it asks for, though there is more room on the other'] = async () => { assert.ok(asked > 0, 'no such place was seen'); console.log(`     ${asked} of them`) }
tests['one that is wider than the room beside its button lies above it or below it, never over it'] = async () => {
  for (const [width, height] of [[1200, 800], [1000, 700], [390, 900]]) {
    await b.tell('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 2, mobile: false })
    await to('date-picker')
    await b.tell('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
    await sleep(400)
    // The days with prices are 420 wide.
    await b.js(`(() => { window.opener_ = [...document.querySelectorAll('#app [aria-expanded=false]')].filter(e => e.checkVisibility() && /2026/.test(e.textContent) && /,/.test(e.textContent)).at(1); opener_.scrollIntoView({ block: 'end' }); return 0 })()`)
    await sleep(200)
    await b.press('window.opener_')
    await sleep(400)
    const lies = await b.js(`(() => { const p = document.querySelector('[popover]:popover-open'), a = opener_.getBoundingClientRect(), r = p.getBoundingClientRect(), k = p.firstElementChild.getBoundingClientRect()
      return { over: Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top), room: innerWidth - a.left, wide: k.width, left: k.left, right: k.right, top: r.top, bottom: r.bottom, within: [innerWidth, innerHeight], above: a.top } })()`)
    assert.ok(lies.wide > 330 && lies.above > lies.bottom - lies.top, 'not the one this is about: ' + JSON.stringify(lies))
    assert.ok(lies.over <= 0, 'it lies over its button: ' + JSON.stringify(lies))
    assert.ok(lies.left >= -0.5 && lies.right <= lies.within[0] + 0.5 && lies.top >= -0.5 && lies.bottom <= lies.within[1] + 0.5, 'partly outside: ' + JSON.stringify(lies))
    // As in the windows of the systems.
    if (width > lies.right - lies.left + 16) assert.ok(lies.left >= 7.5 && lies.right <= width - 7.5, 'it is not clear of the edge of the window: ' + JSON.stringify(lies))
    if (width === 1200) assert.ok(lies.room < lies.wide, 'there is room beside it: ' + JSON.stringify(lies))
    // The one it was placed by last is gone from its style as it leaves.
    await b.tell('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await b.tell('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await sleep(500)
    assert.equal(await b.js("document.querySelectorAll('[popover]:popover-open').length"), 0, 'it stays')
  }
}
tests['it goes along when what it belongs to is scrolled, and to the other side where it does not fit'] = async () => {
  await b.tell('Emulation.setDeviceMetricsOverride', { width: 1200, height: 500, deviceScaleFactor: 2, mobile: false })
  await to('menu')
  await b.js("window.can = CSS.supports; CSS.supports = (...a) => !String(a[0]).includes('position-area') && can.apply(CSS, a); 0")
  // One in a part that scrolls.
  await b.press(openers + ".find(e => { for (let u = e.parentElement; u; u = u.parentElement) if (u.scrollHeight > u.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(u).overflowY)) return true })")
  await sleep(400)
  const lies = `(() => { const e = document.querySelector('[popover]:popover-open'), s = ui_web.page.dom.specOf(e).attrs.style, a = document.querySelector('[data-u="' + /position-anchor:--a(\\w+)/.exec(s)[1] + '"]').getBoundingClientRect(), p = e.getBoundingClientRect(); return { above: a.y - p.bottom, below: p.y - a.bottom, at: a.y, high: innerHeight } })()`
  const was = await b.js(lies), beside = x => Math.max(x.above, x.below)
  assert.ok(beside(was) >= 0 && beside(was) < 30, JSON.stringify(was))
  const moved = await b.js("(() => { for (let e = document.querySelector('[data-u=\"' + /position-anchor:--a(\\w+)/.exec(ui_web.page.dom.specOf(document.querySelector('[popover]:popover-open')).attrs.style)[1] + '\"]'); e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)) { e.scrollTop += 60; return true } return false })()")
  assert.ok(moved, 'nothing there can be scrolled')
  await sleep(200)
  const is = await b.js(lies)
  assert.ok(Math.abs(is.at - was.at) > 20, 'it was not scrolled')
  assert.ok(beside(is) >= 0 && beside(is) < 30, JSON.stringify(is))
  await b.js('CSS.supports = can; 0')
}
await run(b, tests, folder)
