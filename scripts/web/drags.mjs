// What a browser does by itself with a pointer, and what it is not to do here: selecting, scrolling, carrying away. And what is drawn with its WebGPU. Arguments: the address of the gallery, and a folder for pictures.
import assert from 'node:assert/strict'
import { helpers, near, open, run, sleep } from './browser.mjs'

const [url, folder] = process.argv.slice(2)
const b = await open(url, folder)
const { js, press, until } = b, { button, key, box, during } = helpers(b)
const go = async (path, title) => {
  await b.tell('Page.navigate', { url: url + path }); await sleep(300)
  await until(`window.ui_web?.page.tree && document.querySelector('#app h1')?.textContent === ${JSON.stringify(title)}`, 'the page ' + title)
}
const middle = async what => { const r = await box(what); return [r.x + r.width / 2, r.y + r.height / 2] }
/** Presses at the first place and lets go at the last. */
const drag = async (...way) => {
  const [[x, y], ...rest] = way
  let at = [x, y]
  await b.mouse('mousePressed', x, y)
  for (const to of rest) { for (let i = 1; i <= 6; i++) await b.mouse('mouseMoved', at[0] + (to[0] - at[0]) * i / 6, at[1] + (to[1] - at[1]) * i / 6, { buttons: 1 }); at = to }
  return () => b.mouse('mouseReleased', ...at)
}
const touch = async (from, to, { rests = 0, steps = 12 } = {}) => {
  const at = i => [{ x: from[0] + (to[0] - from[0]) * i / steps, y: from[1] + (to[1] - from[1]) * i / steps }]
  await b.tell('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
  await sleep(rests)
  for (let i = 1; i <= steps; i++) { await b.tell('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) }); await sleep(16) }
  await b.tell('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
/** No finger any more, also if what was tried with one went wrong: the next would be tried with it still down.
    The pages were written once, for a mouse. Under a finger the app says and draws some things otherwise, and tells of it. */
const lifts = async before => {
  await b.tell('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }).catch(() => {})
  await b.tell('Emulation.setTouchEmulationEnabled', { enabled: false })
  await b.tell('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 2, mobile: false })
  b.logs.push(...b.logs.splice(before).filter(l => !/^the server wrote \d+ things otherwise/.test(l)))
}
/** `f` with fingers. */
const fingers = (f, { points = 1, ...screen } = {}) => async () => {
  const before = b.logs.length
  await b.tell('Emulation.setDeviceMetricsOverride', { width: 1200, height: 500, deviceScaleFactor: 2, mobile: true, ...screen })
  await b.tell('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: points })
  try { await f() } finally { await lifts(before) }
}
const chosen = 'String(getSelection())', stands = "[document.scrollingElement, document.body, document.querySelector('#app')].map(e => e.scrollTop + e.scrollLeft).join()"
const chart = "document.querySelector('#app [aria-label^=Area][data-points]')"
const card = button('Card'), puck = button('Puck'), main = "[...document.querySelectorAll('#app .scroll')].find(e => e.getBoundingClientRect().x > 230)"

/** Card "From one place to another" of the gestures: one of its crates, what shows it at the pointer, and how many sides are lit as its target. */
const crates = "[...document.querySelectorAll('#app [data-drag=rests]')].filter(e => /^(Apples|Pears|Plums)/.test(e.innerText))", pears = crates + ".find(e => e.innerText.startsWith('Pears'))"
const picture = `[...document.querySelectorAll('.label')].filter(e => e.textContent === 'Pears' && !${pears}.contains(e)).map(e => e.parentElement.getBoundingClientRect().x)`
const lit = `[...${pears}.closest('.hstack').parentElement.children, ...${pears}.parentElement.parentElement.children].filter(e => / border-accent/.test(e.className)).length`
const crate = async () => {
  await js(pears + ".scrollIntoView({ block: 'center', behavior: 'instant' })"); await sleep(300)
  const r = await box(pears), wide = await js(pears + '.parentElement.getBoundingClientRect().width') + 12
  return { ...r, x: r.x, y: r.y, height: r.height, wide }
}

/** Takes a row of a long list to its edge, and lets go of it there. */
const rows = async (finger, busy = false) => {
  const list = "[...document.querySelectorAll('#app .scroll')].find(e => e.clientHeight < 260 && e.scrollHeight > 5000 && /Answer the review/.test(e.innerText))"
  const held = "[...document.querySelectorAll('#app [role=option]')].filter(e => getComputedStyle(e).zIndex === '50').map(e => e.innerText).join()"
  await go('list', 'List')
  await js(`window.list = ${list}; list.scrollIntoView({ block: 'center', behavior: 'instant' }); list.scrollTop = 4000; 0`); await sleep(500)
  const r = await box('list'), x = r.x + 120, y = r.y + 150, top = 'list.scrollTop'
  const send = (type, at) => finger ? b.tell('Input.dispatchTouchEvent', { type: { mousePressed: 'touchStart', mouseMoved: 'touchMove', mouseReleased: 'touchEnd' }[type], touchPoints: type === 'mouseReleased' ? [] : [{ x, y: at }] }) : b.mouse(type, x, at, { buttons: 1 })
  const name = await js(`document.elementFromPoint(${x}, ${y}).closest('[role=option]').innerText`), was = await js(top)
  // Busy from when the pointer is down until long after it goes on: all of that is heard at once then.
  if (busy) await js('addEventListener("pointerdown", () => { const end = performance.now() + 1500; while (performance.now() < end); }, { once: true }); 0')
  // Not one after the other has come: a page that is busy answers late, and the hand does not wait for it.
  const all = [send('mousePressed', y)]; await sleep(finger ? 600 : 50)
  for (let i = 1; i <= 7; i++) all.push(send('mouseMoved', y - i * 20))
  await Promise.all(all)
  await until(`${top} < ${was - 700}`, 'the list scrolls on')
  assert.equal(await js(held), name)
  await send('mouseReleased', r.y + 10); await sleep(600)
  assert.equal(await js(held), '')
  assert(await js(`[...list.querySelectorAll('[role=option]')].some(e => e.innerText === ${JSON.stringify(name)} && e.getBoundingClientRect().y < ${r.y + 80})`), 'it lands where it is let go')
}

const tests = {
  async 'what is dragged down takes neither the page nor a selection along'() {
    await go('gestures', 'Gestures')
    const [x, y] = await middle(card), was = await js(main + '.scrollTop')
    const up = await drag([x, y], [x + 60, y + 90], [x + 80, 799])
    assert.equal(await js(chosen), ''); assert.equal(await js(stands), '0,0,0'); assert.equal(await js(main + '.scrollTop'), was)
    await up()
  },
  async 'something that is thrown glides on, tells where it is, and what follows it goes along'() {
    await go('gestures', 'Gestures')
    const [x, y] = await middle(card), dot = "[...document.querySelectorAll('#app .hstack')].find(e => e.children.length === 6 && e.textContent === '').getBoundingClientRect().x", before = await js(dot)
    await drag([x, y], [x + 60, y + 24]); near((await middle(card))[0], x + 60)
    // One after the other without waiting for answers: on a busy machine the hand would rest before it lets go.
    await Promise.all([...[70, 80, 90, 100].map(n => b.mouse('mouseMoved', x + n, y + n * 0.4, { buttons: 1 })), b.mouse('mouseReleased', x + 100, y + 40)])
    // The last point takes it longest.
    let at = 0
    for (let was = -1; at !== was;) { was = at; await sleep(600); at = (await middle(card))[0] - x }
    assert(at > 101, `it stays at ${at}`)
    near(await js(dot) - before, at / 2)
    const said = await js("document.querySelector('#app').innerText.match(/-?\\d+, -?\\d+/g)")
    assert(said?.some(s => Math.abs(parseInt(s) - at) <= 0.51), `it is at ${at}, and what is written below is ${said}`)
  },
  async 'what has stops comes to rest at one, by the hand, by a key and by the app'() {
    const [x, y] = await middle(puck)
    await (await drag([x, y], [x + 100, y + 60]))()
    await sleep(1500)
    const right = await middle(puck); near(right[1], y); near(right[0], x + 160)
    await js(puck + '.focus()'); await key('ArrowLeft', 37); await sleep(1500); near((await middle(puck))[0], x)
    await press(button('Left')); await sleep(1500); near((await middle(puck))[0], x - 160)
  },
  async 'Escape takes a drag back'() {
    const [x, y] = await middle(card), up = await drag([x, y], [x + 50, y])
    await key('Escape', 27); await sleep(1500); near((await middle(card))[0], x); await up()
  },
  async 'a text is selected all the same, and that does not scroll the page away'() {
    const at = await box("[...document.querySelectorAll('#app .label, #app .paragraph')].find(e => e.textContent.startsWith('Dragged, thrown'))")
    const up = await drag([at.x + 2, at.y + 8], [at.x + 90, at.y + 8])
    assert((await js(chosen)).length > 5, await js(chosen))
    await b.mouse('mouseMoved', at.x + 200, 799, { buttons: 1 }); await sleep(400)
    assert.equal(await js(stands), '0,0,0')
    await up(); await js('getSelection().empty()')
  },
  async 'something is dragged to another place with its picture, and Escape leaves it where it was'() {
    await go('gestures', 'Gestures')
    const at = await crate(), [x, y] = [at.x + 30, at.y + at.height / 2], wide = at.wide
    let up = await drag([x, y], [x + 40, y + 10], [x + wide, y + 20])
    await until(picture + '.length === 1', 'the picture'); near((await js(picture))[0], at.x + wide); near(await js(lit), 1)
    assert.equal(await js(chosen), ''); assert.equal(await js(stands), '0,0,0')
    await key('Escape', 27); await until(picture + '.length === 0', 'the picture is gone'); await up()
    near((await box(pears)).x, at.x); near(await js(lit), 0)
    up = await drag([x, y], [x + 40, y + 10], [x + wide, y + 20]); await up()
    await until(`${pears}.getBoundingClientRect().x > ${at.x + 100}`, 'the crate is on the other side')
    assert.equal(await js(picture + '.length'), 0); near(await js(lit), 0)
  },
  async 'something is dragged out of a popover, over which its picture lies, and that stays open'() {
    await go('gestures', 'Gestures')
    const at = await crate(), all = "[...document.querySelectorAll('#app [data-drag=rests]')]", figs = all + ".find(e => e.innerText.startsWith('Figs'))"
    await js(button('The store') + '.click()'); await until(figs + "?.closest(':popover-open') != null", 'the store is open'); await sleep(400)
    const [x, y] = await middle(figs), shown = "[...document.querySelectorAll(':popover-open')].filter(e => /^Figs/.test(e.innerText) && !e.contains(" + figs + "))"
    const up = await drag([x, y], [x + 20, y + 4], [at.x + 40, at.y + 20])
    await until(shown + '.length === 1', 'the picture'); near(await js(lit), 1)
    // It opened after the store, so it is over that.
    const r = await js(shown + "[0].getBoundingClientRect().toJSON()"), from = await box(figs)
    near(r.x, from.x + at.x + 40 - x); near(r.y, from.y + at.y + 20 - y)
    await up(); await until(shown + '.length === 0', 'the picture is gone')
    await until(figs + "?.closest(':popover-open') === null", 'it is on the side'); near((await box(figs)).x, at.x)
    assert.equal(await js(all + ".find(e => e.innerText.startsWith('Cherries')).closest(':popover-open') !== null"), true)
  },
  'a finger that rested takes it there, and the page does not scroll': fingers(async () => {
    await go('gestures', 'Gestures')
    const at = await crate(), [x, y] = [at.x + 30, at.y + at.height / 2], was = await js(main + '.scrollTop')
    await touch([x, y], [x + at.wide, y + 20], { rests: 600, steps: 20 })
    await until(`${pears}.getBoundingClientRect().x > ${at.x + 100}`, 'the crate is on the other side')
    assert.equal(await js(main + '.scrollTop'), was); assert.equal(await js(stands), '0,0,0'); assert.equal(await js(picture + '.length'), 0)
  }),
  'one that did not rest scrolls the page, and takes nothing along': fingers(async () => {
    await go('gestures', 'Gestures')
    const at = await crate(), [x, y] = [at.x + 30, at.y + at.height / 2], was = await js(main + '.scrollTop')
    await touch([x, y], [x, y - 120]); await sleep(900)
    assert(await js(main + '.scrollTop') > was + 40, 'the page scrolls'); near((await box(pears)).x, at.x)
  }),
  async 'the keyboard takes it there too, and it has the focus where it is then'() {
    await go('gestures', 'Gestures')
    const at = await crate(), focused = "document.activeElement?.innerText.split('\\n')[0] ?? ''", read = "document.querySelector('[aria-live=polite]')?.textContent ?? ''"
    // Only a key that was pressed before makes the focus one of the keyboard.
    await key('Tab', 9); await js(pears + '.focus()')
    await key(' ', 32); await until(picture + '.length === 1', 'the picture'); near(await js(lit), 1)
    await until(read + ".includes('The right side')", 'the side is read aloud'); assert.match(await js(read), /^Picked up\. Tab goes/)
    // There is only one that fits. The focus stays.
    await key('Tab', 9); near(await js(lit), 1); assert.equal(await js(focused), 'Pears')
    await key('Escape', 27); await until(picture + '.length === 0', 'the picture is gone'); near((await box(pears)).x, at.x); near(await js(lit), 0)
    await key(' ', 32); await until(picture + '.length === 1', 'the picture'); await key(' ', 32)
    await until(`${pears}.getBoundingClientRect().x > ${at.x + 100}`, 'the crate is on the other side'); await sleep(200)
    assert.equal(await js(focused), 'Pears'); assert.equal(await js(picture + '.length'), 0)
    // Enter presses it, which takes it back.
    await js(pears + '.click()'); await until(`${pears}.getBoundingClientRect().x < ${at.x + 10}`, 'the crate is back')
  },
  async 'a row that is dragged to the edge scrolls its list, and lands there'() {
    await go('kanban', 'Kanban')
    const grips = "[...document.querySelectorAll('#app [data-drag=rests]')]"
    assert(await js(grips + '.length') > 3)
    const [x, y] = await middle(grips + '[0]'), name = (await js(grips + '[0].innerText')).split('\n')[0]
    const up = await drag([x, y], [x + 20, y + 60], [x + 330, y + 60])
    assert.equal(await js(chosen), ''); assert.equal(await js(stands), '0,0,0')
    await up(); await sleep(900)
    const now = await middle(`${grips}.find(e => e.innerText.startsWith(${JSON.stringify(name)}))`)
    assert(now[0] - x > 200, `${name} is at ${now[0]}, and was at ${x}`)
  },
  async 'a wheel that turns sideways moves what takes that, and nothing else'() {
    await go('carousel', 'Carousel')
    await js("window.reel = ui_web.page.dom.at.get((function find(n) { return n.props.swipe !== undefined ? n.uid : n.kids.reduce((a, k) => a ?? find(k), undefined) })(ui_web.page.tree)); reel.scrollIntoView({ block: 'center' }); 0")
    const [x, y] = await middle('reel')
    const seen = await during("Math.round([...reel.querySelectorAll('*')].reduce((sum, e) => sum + e.getBoundingClientRect().x, 0))", async () => { for (let i = 0; i < 12; i++) { await b.tell('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 30, deltaY: 0 }); await sleep(16) } })
    assert(new Set(seen).size > 5, `${new Set(seen).size} places`)
  },
  'a finger that goes along what it drags drags it, and one that goes across scrolls the page': fingers(async () => {
    await go('gestures', 'Gestures')
    const [x, y] = await middle(puck)
    await touch([x, y], [x, y - 150]); await sleep(900)
    assert(await js(main + '.scrollTop') > 60, 'the page scrolls'); near((await middle(puck))[0], x)
    // What the finger threw goes on for as long as it does: only then is the page put back.
    await until(`new Promise(done => { const e = ${main}, was = e.scrollTop; setTimeout(() => done(e.scrollTop === was), 150) })`, 'the page stands still')
    await js(main + '.scrollTo({ top: 0, behavior: "instant" })'); await until(main + '.scrollTop === 0', 'the page is at its top')
    await touch([x, y], [x + 120, y + 10]); await sleep(1500)
    near((await middle(puck))[0], x + 160); assert.equal(await js(main + '.scrollTop'), 0)
  }),
  'a finger moves what goes anywhere, and the page stays': fingers(async () => {
    await go('gestures', 'Gestures')
    await js(card + ".scrollIntoView({ block: 'center', behavior: 'instant' })"); await sleep(300)
    const [x, y] = await middle(card), was = await js(main + '.scrollTop')
    await touch([x, y], [x + 40, y - 60]); await sleep(1500)
    assert.equal(await js(main + '.scrollTop'), was); assert((await middle(card))[0] > x + 20)
    assert.equal(await js(stands), '0,0,0')
  }),
  'a sheet is pulled down by what scrolls in it once that is at its top, and scrolls until then': fingers(async () => {
    await go('sheet', 'Dialog & sheet')
    // Lower than what is in it, as a phone on its side.
    await b.tell('Emulation.setDeviceMetricsOverride', { width: 1200, height: 200, deviceScaleFactor: 2, mobile: true }); await sleep(300)
    const sheet = "document.querySelector('#app [role=dialog]')", inner = sheet + ".querySelector('.scroll')", top = inner + '.scrollTop'
    await press(button('From below')); await until(`${sheet} && ${inner}`, 'the sheet'); await sleep(900)
    assert(await js(`${inner}.scrollHeight > ${inner}.clientHeight + 20`), 'there is more in it than it is high')
    const [x, y] = await middle(inner)
    await touch([x, y], [x, y - 60]); await sleep(500)
    const far = await js(top); assert(far > 15, `it is scrolled to ${far}`)
    // Back to the top: that scrolls, and the sheet stays.
    await touch([x, y - 30], [x, y + 60]); await sleep(900)
    assert(await js(top) < far); assert(await js(`${sheet} !== null`), 'it is still there')
    await js(top + ' = 0'); await sleep(200)
    // Over half of its height: how fast a finger is here goes by what else the machine does, and a slow one that stops before that leaves it open.
    const { y: edge } = await box(inner), far_enough = await js(`${sheet}.clientHeight / 2 + 10`)
    await touch([x, edge + 4], [x, edge + 4 + far_enough]); await until(`${sheet} === null`, 'the sheet is gone')
  }),
  'a finger that rests lifts a card, and one that does not scrolls': fingers(async () => {
    await go('kanban', 'Kanban')
    const grips = "[...document.querySelectorAll('#app [data-drag=rests]')]", [x, y] = await middle(grips + '[1]'), name = (await js(grips + '[1].innerText')).split('\n')[0]
    const place = () => middle(`${grips}.find(e => e.innerText.startsWith(${JSON.stringify(name)}))`)
    const at = Math.min(y, 450)
    await touch([x, at], [x, at - 80]); await sleep(700); assert.equal((await place())[0], x)
    await js(`${main}.scrollTo({ top: 0, behavior: 'instant' })`); await sleep(200)
    await touch([x, at], [x + 330, at - 10], { rests: 600, steps: 20 }); await sleep(900)
    assert((await place())[0] - x > 200, 'it is in the next column')
  }),
  async 'a chart reads what the pointer is on, and nothing once it is gone'() {
    await go('charts', 'Charts')
    const said = "document.querySelector('#app').innerText.match(/Reading .*/)?.[0] ?? ''", r = await box(chart)
    assert.equal(await js(said), '')
    for (const part of [0.3, 0.5]) {
      const was = await js(said)
      for (let i = 0; i < 4; i++) await b.mouse('mouseMoved', r.x + r.width * part + i * 3, r.y + 150)
      await until(`(${said}) !== ${JSON.stringify(was)}`, 'another day is read')
    }
    await b.mouse('mouseMoved', r.x + 100, r.y - 60)
    await until(`(${said}) === ''`, 'nothing is read')
  },
  async 'a pinch is for what can be made larger, and never for the page'() {
    await go('charts', 'Charts')
    await js("window.kept = []; addEventListener('wheel', e => kept.push(e.defaultPrevented)); 0")
    const r = await box(chart), days = chart + "?.textContent", was = await js(days)
    const pinch = async (x, y) => { for (let i = 0; i < 8; i++) await b.tell('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -12, modifiers: 2 }); await sleep(400) }
    await pinch(r.x + r.width / 2, r.y + 150)
    assert.notEqual(await js(days), was, 'the chart shows fewer days')
    const near = await js(days)
    await pinch(30, 30)
    assert.equal(await js(days), near)
    assert(await js('kept.length > 3 && kept.every(Boolean)'), 'the browser gets none of it')
    assert.equal(await js('visualViewport.scale'), 1)
  },
  async 'rows in the hand stay there however far the list scrolls'() { await rows(false) },
  'they do in one that a finger lifted': fingers(() => rows(true), { height: 800, mobile: false }),
  'a finger that rested has lifted them, though the page was busy and heard of it with all that came after': fingers(() => rows(true, true), { height: 800, mobile: false }),
  'a list that is pulled down with a finger tells how far, and asks for more once it is let go': fingers(async () => {
    await go('scroll', 'Scroll')
    const list = "[...document.querySelectorAll('#app .scroll')].find(e => /A parcel|Photos from Sunday/.test(e.innerText) && e.clientHeight < 400)", said = "document.querySelector('#app').innerText.match(/Looking for mail|\\d+ messages/)?.[0]"
    await until(list)
    await js(list + ".scrollIntoView({ block: 'center' })"); await sleep(200)
    const r = await box(list), x = r.x + r.width / 2, y = r.y + 40, first = list + '.children[1].getBoundingClientRect().y - ' + list + '.getBoundingClientRect().y'
    const mark = list + ".children[0]", rest = await js(first)
    // Not far enough: nothing is asked for, and it goes back.
    await touch([x, y], [x, y + 40]); await sleep(700)
    assert.equal(await js(said), '9 messages'); near(await js(first), rest)
    const at = i => [{ x, y: y + i * 10 }]
    await b.tell('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
    for (let i = 1; i <= 16; i++) { await b.tell('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) }); await sleep(16) }
    await sleep(100)
    const way = await js(first) - rest
    assert.ok(way > 56 && way < 160, 'pulled ' + way)
    assert.ok(Number(await js(`getComputedStyle(${mark}).opacity`)) > 0.95, 'the arrow is not seen')
    assert.equal(await js(said), '9 messages')
    await b.tell('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await until(said + " === 'Looking for mail'"); await until(said + " === '11 messages'")
    await sleep(600)
    near(await js(first), rest)
    // Up again, and a list that is not at its top, scroll as they always do.
    await touch([x, y + 120], [x, y + 20]); await sleep(300)
    const far = await js(list + '.scrollTop')
    assert.ok(far > 40, 'scrolled ' + far)
    await touch([x, y], [x, y + 30]); await sleep(300)
    assert.ok(await js(list + '.scrollTop') < far); assert.equal(await js(said), '11 messages')
  }),
  'a finger turns a large picture to the side, and pulls it away downwards': fingers(async () => {
    await go('photos', 'Photos')
    const large = "document.querySelector('[role=dialog]')", which = large + "?.innerText.match(/(\\d+) \\/ \\d+/)?.[1]", swipe = async (x, y) => { await touch([450, 300], [450 + x, 300 + y]); await sleep(700) }
    await js("document.querySelector('#app [aria-label=\"Picture 2\"]').click()"); await until(which + " === '2'"); await sleep(600)
    await swipe(-350, 10); assert.equal(await js(which), '3')
    await swipe(350, 10); assert.equal(await js(which), '2')
    await swipe(0, 60); assert.equal(await js(which), '2', 'a little is not enough')
    await swipe(0, 450); assert(await js(large + ' === null'), 'more than half of its height is')
  }, { width: 900, height: 800 }),
  'two fingers make a chart larger, and one on what does not scroll does not move the page about': fingers(async () => {
    await go('command', 'Command')
    await js("window.kept = []; addEventListener('touchmove', e => kept.push(e.defaultPrevented)); 0")
    const rows = "document.querySelector('#app [role=dialog] .scroll')", open = async what => { await js(button(what) + '.click()'); await until(rows, 'the palette'); await sleep(500) }
    const pull = async () => { const p = await box(rows); await js('kept.length = 0; 0'); await touch([p.x + 90, p.y + 200], [p.x + 90, p.y + 60]); await sleep(300) }
    await open('Search for a command')
    assert(await js(`${rows}.scrollHeight <= ${rows}.clientHeight`), 'all of it is seen')
    await pull(); assert(await js('kept.length > 0 && kept.every(Boolean)'), 'nothing is left to the browser, but ' + await js('kept.join()'))
    // A keyboard that lies over the page, as that of Safari: the app has what is left, and the rows scroll in it.
    await js("Object.defineProperty(visualViewport, 'height', { value: 380, configurable: true }); visualViewport.dispatchEvent(new Event('resize')); 0"); await sleep(500)
    // The window is as large as before, only less of it is seen: an app that goes by its size stays as it is.
    assert.equal(await js("document.querySelector('#app').clientHeight"), 820)
    assert(await js(`${rows}.getBoundingClientRect().bottom <= 380 && ${rows}.scrollHeight > ${rows}.clientHeight`), 'the palette fits')
    await pull(); assert(await js(rows + '.scrollTop') > 20, 'the rows scroll'); assert.equal(await js(stands), '0,0,0')
    await js("delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); 0"); await sleep(300)
    assert(await js(`${rows}.clientHeight >= 400`), 'the palette has its room again')

    await go('input', 'Input')
    // A field that would lie under the keyboard is brought above it, also the last one, and after that all is as it was.
    const field = "[...document.querySelectorAll('#app input:not([type=checkbox]):not([type=range]), #app textarea')].filter(e => e.getBoundingClientRect().x > 300 && !e.disabled).at(-1)"
    await js(`window.field = ${field}; window.long = ${main}.scrollHeight; field.focus({ preventScroll: true }); 0`)
    await js("Object.defineProperty(visualViewport, 'height', { value: 380, configurable: true }); visualViewport.dispatchEvent(new Event('resize')); 0"); await sleep(900)
    const at = await box('field'); assert(at.bottom <= 380 && at.y > 0, `the field is at ${at.y} to ${at.bottom}`)
    await js("delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); 0"); await sleep(300)
    assert.equal(await js(main + '.scrollHeight'), await js('long'))

    // Last: once two fingers were there, Chrome gives the next page none from here.
    await go('charts', 'Charts')
    const r = await box(chart), days = chart + '?.textContent', was = await js(days), many = `Math.max(...[...${chart}.querySelectorAll('path')].map(p => (p.getAttribute('d').match(/[LCQ]/g) ?? []).length))`, before = await js(many), [x, y] = [r.x + r.width / 2, r.y + 150]
    const two = far => [{ x: x - far, y }, { x: x + far, y }]
    await b.tell('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: two(40) })
    for (let i = 1; i <= 10; i++) { await b.tell('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: two(40 + i * 8) }); await sleep(16) }
    await b.tell('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await until(`${days} !== ${JSON.stringify(was)}`, 'the chart shows fewer days'); assert.equal(await js('visualViewport.scale'), 1)
    // To the end of it, though the line the fingers came down on is drawn anew at the first step: they went three times as far apart.
    await until(`${many} < ${before / 2}`, `less than half of ${before} days`)
  }, { width: 1180, height: 820, points: 5 }),
  async 'the graphics processor of the browser draws, goes on by itself, and says what is wrong'() {
    if (!await js('navigator.gpu?.requestAdapter().then(a => !!a)')) { console.log('     there is no GPU here'); return }
    await go('shader', 'Shader')
    const canvas = "document.querySelector('#app canvas')"
    await until(canvas)
    /** As it is seen. */
    const look = async () => { const { x, y, width, height } = await box(canvas); return (await b.tell('Page.captureScreenshot', { clip: { x: x + 20, y: y + 20, width: width - 40, height: Math.min(height, 760 - y) - 40, scale: 0.25 } })).data }
    await sleep(500)
    const one = await look(), turns = await js('ui_web.page.turns.length'); await sleep(700); const two = await look()
    assert(one.length > 4000, `${one.length} letters: it is of one color`); assert(one !== two, 'it stands still'); assert.equal(await js('ui_web.page.turns.length'), turns)
    await press(button('Pause')); await sleep(300); const still = await look(); await sleep(300); assert(await look() === still, 'it goes on')
    await press("document.querySelector('#app textarea')"); await key('End', 35); await b.tell('Input.insertText', { text: ' nonsense(' })
    await until("/Line \\d+/.test(document.querySelector('#app').innerText)", 'what is wrong')
    await sleep(500); const said = await js('ui_web.page.turns.length'); await sleep(500); assert(await js('ui_web.page.turns.length') - said < 3, 'it is told again and again')
    await press(button('Ripple')); await sleep(600)
    assert(!await js("/Line \\d+/.test(document.querySelector('#app').innerText)")); assert(await look() !== still, 'it is the same')
    await go('particles', 'Particles'); await until(canvas); await sleep(600)
    const dots = await look(); await sleep(500); assert(await look() !== dots, 'they stand still')
    await b.shot(folder + '/particles.png')
  },
}
await run(b, tests, folder)
