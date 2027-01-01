// Goes through the gallery as somebody who uses it: `scripts/web.py test`. Arguments: the address, and a folder for pictures.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { helpers, near, open, run, sleep } from './browser.mjs'
import { cuts } from './cuts.mjs'

const [url, folder] = process.argv.slice(2)
mkdirSync(folder, { recursive: true })
const b = await open(url, folder)
const { js, press, until } = b, { button, key, box, during } = helpers(b)
// Side bar: what is left of the page.
const SIDE = "[...document.querySelectorAll('#app button')].filter(e => { const r = e.getBoundingClientRect(); return r.right < 230 && r.width > 150 })"
const go = async name => { await press(`${SIDE}.find(e => e.textContent === ${JSON.stringify(name)})`); await until(`document.querySelector('h1')?.textContent === ${JSON.stringify(name)}`, 'the page ' + name) }
const tests = {
  async 'every page opens'() {
    const names = await js(SIDE + '.map(e => e.textContent)')
    assert(names.length > 80)
    for (const name of names) { await go(name); assert.equal(await js("document.getElementById('ended')?.textContent ?? ''"), '', name) }
  },
  async 'every page has an address'() {
    await go('Slider'); assert.equal(await js('location.pathname'), '/slider')
    await go('Toast')
    await js('history.back()'); await until("document.querySelector('h1')?.textContent === 'Slider'")
    await js('history.forward()'); await until("document.querySelector('h1')?.textContent === 'Toast'")
    await b.tell('Page.navigate', { url: url + 'week-calendar' })
    // What a server wrote has it before the app is there to be pressed.
    await until("window.ui_web?.page.tree && document.querySelector('h1')?.textContent === 'Week calendar'")
    assert.equal(await js('location.pathname'), '/week-calendar')
  },
  async 'a shortcut for all apps is refused at once, and again when it is asked for again'() {
    await go('Keyboard')
    const listen = "document.querySelector('[role=switch][aria-label=\"Listen for it\"]')", refused = "[...document.querySelectorAll('#app *')].some(e => !e.children.length && e.textContent.startsWith('The system did not take it'))"
    assert.equal(await js(refused), false)
    await press(listen); await until(refused, 'the refusal'); assert.equal(await js(listen + '.ariaChecked'), 'false')
    await press(listen); await sleep(500); assert.equal(await js(listen + '.ariaChecked'), 'false'); assert.equal(await js(refused), true)
  },
  async 'a text cut in the middle or at the start is copied and read aloud as a whole'() {
    await go('Text'); await cuts(js)
    const { nodes } = await b.tell('Accessibility.getFullAXTree'), said = nodes.filter(n => !n.ignored && n.role?.value === 'StaticText').map(n => n.name.value).filter(n => /\.jpg/.test(n))
    assert.deepEqual(said.sort(), (await js("[...document.querySelectorAll('.label')].map(e => e.textContent).filter(t => /\\.jpg$/.test(t))")).sort())
    assert.equal(await js("window.find('harbour/pictures/2026')"), true); await js('getSelection().removeAllRanges()')
  },
  async 'a list goes to a row that was not made yet, and to its end'() {
    await go('List')
    // How far its line is from the top of the log, and whether it is the last thing there.
    const line = n => `(() => { const e = [...document.querySelectorAll('#app *')].find(e => !e.children.length && e.textContent === '${n}'); if (!e) return null; let up = e.parentElement; while (!/auto|scroll/.test(getComputedStyle(up).overflowY)) up = up.parentElement; const a = e.getBoundingClientRect(), b = up.getBoundingClientRect(); return { above: a.y - b.y, below: b.bottom - a.bottom, room: b.height } })()`
    assert.equal(await js(line(500)), null)
    await press(button('Line 500 at the top')); await until(line(500), 'line 500'); await sleep(900)
    const top = await js(line(500))
    assert(top.above >= 0 && top.above < 12, JSON.stringify(top))
    await press(button('In the middle')); await sleep(900)
    const mid = await js(line(500))
    assert(Math.abs(mid.above - mid.below) < 12, JSON.stringify(mid))
    await press(button('To the end')); await until(line(1000), 'the last line'); await sleep(900)
    const end = await js(line(1000))
    assert(end.below >= 0 && end.below < 12, JSON.stringify(end))
  },
  async 'something goes by its own place in a scroll, and what is seen for the first time comes up once'() {
    await go('Scroll')
    const boat = (name, nth) => `[...document.querySelectorAll('#app *')].filter(e => !e.children.length && e.textContent === '${name}')[${nth}]`
    const ledge = (name, nth) => `${boat(name, nth)}.closest('.scroll')`, look = (name, nth) => `(e => ({ seen: +getComputedStyle(e).opacity, tall: e.getBoundingClientRect().height, waits: e.hasAttribute('data-unseen') }))(${boat(name, nth)}.parentElement)`
    await js(ledge('Alba', 0) + ".scrollIntoView({ block: 'center' })"); await sleep(300)
    // 68 from one to the next in 240, and each is 56 high: Fulmar comes at 352.
    const at = async y => { await js(`${ledge('Alba', 0)}.scrollTop = ${y}`); await sleep(150); return js(look('Fulmar', 0)) }
    const [low, half, mid, out] = [await at(100), await at(156), await at(260), await at(380)]
    assert(low.seen < 0.01 && mid.seen === 1 && Math.abs(mid.tall - 56) < 0.1, JSON.stringify({ low, mid }))
    // 42 of 294 on its way, which is 0.143 of it, or 0.476 of the first stop.
    near(half.seen, 0.476, 0.03); near(half.tall, 56 * (0.8 + 0.2 * 0.476), 0.7)
    assert(out.seen < 0.6 && out.seen > 0.2, JSON.stringify(out))
    await js(ledge('Alba', 1) + ".scrollIntoView({ block: 'center' })"); await sleep(900)
    assert.deepEqual([(await js(look('Alba', 1))).seen, (await js(look('Juno', 1))).waits], [1, true])
    const come = await during(`['Juno', 'Linnet'].map(n => +getComputedStyle([...document.querySelectorAll('#app *')].filter(e => !e.children.length && e.textContent === n)[1].parentElement).opacity)`, async () => { await js(`${ledge('Alba', 1)}.scrollTop = 400`); await sleep(900) })
    assert(come.some(([a, b]) => a > 0.05 && a < 0.95 && b < a), 'in turn ' + JSON.stringify(come))
    assert.deepEqual(come.at(-1), [1, 1])
    await js(`${ledge('Alba', 1)}.scrollTop = 0`); await sleep(200)
    assert.deepEqual(await js(look('Juno', 1)).then(l => [l.seen, l.waits]), [1, false])
    assert.deepEqual(await js('window.ui_web.page.dom.differs'), [])
    // A box that only cuts off is none that scrolls: the browser moves what is in one by itself.
    if (await js('!!window.ViewTimeline')) assert(await js("[...document.querySelectorAll('#app *')].some(e => getComputedStyle(e).overflowY === 'clip' && getComputedStyle(e).borderTopLeftRadius !== '0px' && e.getAnimations({ subtree: true }).some(a => a.timeline instanceof ViewTimeline && a.timeline.source.classList.contains('scroll')))"))
  },
  async 'a menu is beside its button, hears the arrows and goes with Escape'() {
    await go('Menu')
    await press(button('Note'))
    await until("document.querySelector('[role=menu]')")
    await sleep(400)
    const [of, menu] = [await box(button('Note')), await box("document.querySelector('[role=menu]')")]
    near(menu.x, of.x)
    assert(menu.y >= of.bottom && menu.y < of.bottom + 12)
    await key('ArrowDown', 40)
    await key('Escape', 27)
    await until("!document.querySelector('[role=menu]')", 'the menu goes')
  },
  async 'the button of an open menu closes it'() {
    await press(button('Note'))
    await until("document.querySelector('[role=menu]')")
    await press(button('Note'))
    await until("!document.querySelector('[role=menu]')", 'the menu goes')
    // And it does not come back.
    await sleep(300)
    assert(!await js("!!document.querySelector('[role=menu]')"))
  },
  async 'a dialog has the focus, what is behind it cannot be reached, and Return saves'() {
    await go('Dialog & sheet')
    await press(button('Rename…') + ' ?? ' + button('Rename...'))
    await until("document.activeElement.localName === 'input'", 'the field has the focus')
    assert(await js("!!document.querySelector('#app > [inert]')"))
    await b.tell('Input.insertText', { text: '海边 2' })
    await key('Enter', 13, '\r')
    await until("!document.querySelector('[role=dialog]')", 'the dialog goes')
    assert(await js("document.querySelector('#app').textContent.includes('海边 2') && !document.querySelector('#app > [inert]')"))
  },
  async 'a slider follows the pointer'() {
    await go('Slider')
    const said = await js("[...document.querySelectorAll('[role=slider]')].map(e => ['min', 'max', 'now', 'text'].map(n => e.getAttribute('aria-value' + n)))")
    for (const [low, high, now] of said) assert(low !== null && Number(low) <= Number(now) && Number(now) <= Number(high), JSON.stringify(said))
    assert(said.some(s => s[3]), JSON.stringify(said))
    const of = "document.querySelector('[role=slider]')", was = await js(of + '.parentElement.parentElement.textContent'), at = await box(of)
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
    await b.mouse('mousePressed', x, y)
    for (let i = 1; i < 9; i++) await b.mouse('mouseMoved', x + i * 5, y, { buttons: 1 })
    await b.mouse('mouseReleased', x + 40, y)
    await until(`${of}.parentElement.parentElement.textContent !== ${JSON.stringify(was)}`, 'another value')
  },
  async 'what closes is seen going, and then it is gone'() {
    await go('Menu')
    await press(button('Note'))
    await until("document.querySelector('[role=menu]')")
    await sleep(500)
    const menu = "(m => m && [m.closest('[popover]').hasAttribute('data-leaving') && m.closest('[popover]').inert, +getComputedStyle(m).opacity])(document.querySelector('[role=menu]'))"
    const seen = await during(menu, () => press(button('Note')))
    assert(seen.some(s => s?.[0] && s[1] > 0.05 && s[1] < 0.95), 'it fades')
    assert.equal(await js("document.querySelectorAll('[data-leaving]').length"), 0)
  },
  async 'what makes room glides there, and turns round on the way without a jump'() {
    await go('Accordion')
    const headers = "[...document.querySelectorAll('#app [aria-expanded]')].filter(e => { const r = e.getBoundingClientRect(); return r.x > 230 && r.y > 100 })"
    const second = headers + '[1].getBoundingClientRect().y'
    const timed = await during(`[performance.now(), ${second}]`, async () => { await press(headers + '[1]'); await sleep(150); await press(headers + '[0]') })
    const seen = timed.map(t => t[1])
    assert(new Set(seen).size > 10, `${new Set(seen).size} places`)
    // Over a frame that came late it goes further, and that is no jump.
    const step = Math.max(...seen.slice(1).map((y, i) => timed[i + 1][0] - timed[i][0] > 40 ? 0 : Math.abs(y - seen[i])))
    assert(step < Math.abs(Math.max(...seen) - Math.min(...seen)) * 0.4, `it jumps by ${step}`)
    near(seen.at(-1), seen[0])
  },
  async 'a box that grows breaks no word in it, and moves nothing above it'() {
    await go('Tasks & traces')
    const tabs = "[...document.querySelector('[role=tablist]').querySelectorAll('.label')].map(e => e.offsetHeight)", row = "[...document.querySelectorAll('[role=listitem]')].find(e => e.innerText.startsWith('Weekly'))"
    const title = "[...document.querySelectorAll('#app .label, #app h2, #app h3, #app .heading')].find(e => e.textContent === 'Inbox').getBoundingClientRect().y"
    // For as long as tasks end by themselves, which makes the tabs wider, and rows open and close meanwhile.
    const seen = await during(`[${title}, Math.max(...${tabs}), ${row}.getBoundingClientRect().height]`, async () => { for (let i = 0; i < 6; i++) { await press(row + ".querySelector('button')"); await sleep(450) } })
    assert(new Set(seen.map(s => s[2])).size > 10, 'the row grows and shrinks')
    assert.deepEqual([...new Set(seen.map(s => s[1]))].length, 1, 'no word of a tab is broken')
    assert(Math.max(...seen.map(s => s[0])) - Math.min(...seen.map(s => s[0])) < 1, `what is above goes from ${Math.min(...seen.map(s => s[0]))} to ${Math.max(...seen.map(s => s[0]))}`)
  },
  async 'a page comes out of the picture that leads to it, and goes back into it'() {
    await go('Pages & navigation')
    const find = t => `[...document.querySelectorAll('#app button')].filter(e => e.getBoundingClientRect().x > 230 && e.innerText.trim().startsWith(${JSON.stringify(t)})).at(-1)`
    await js(find('Library') + ".scrollIntoView({ block: 'center', behavior: 'instant' })"); await press(find('Library')); await until(find('Tides'), 'the shelf'); await sleep(900)
    const from = await box(find('Tides'))
    const page = "(e => { while (e && getComputedStyle(e).position !== 'absolute') e = e.parentElement; const r = e?.getBoundingClientRect(); return r && [r.x, r.width, r.y] })([...document.querySelectorAll('#app .paragraph')].find(e => e.textContent.startsWith('The first page of')))"
    const come = (await during(page, () => press(find('Tides')))).filter(Boolean), full = come.at(-1)
    assert(come[0][1] < from.width * 2 && full[1] > from.width * 3, `from ${come[0][1]} to ${full[1]} wide`)
    assert(Math.abs(come[0][0] - from.x) < (from.x - full[0]) * 0.5 + 8, 'it begins at the picture')
    assert(new Set(come.map(p => p[1])).size > 5, 'it is seen on its way')
    await sleep(500)
    const goes = (await during(page, () => press("[...document.querySelectorAll('#app button')].filter(e => e.getBoundingClientRect().x > 230 && e.innerText.trim() === 'Library').at(-1)"))).filter(Boolean)
    assert(goes.at(-1)[1] < from.width * 1.5 && Math.abs(goes.at(-1)[0] - from.x) < 20, `it ends at ${goes.at(-1)}, and the picture is at ${from.x}`)
    assert(!await js(page), 'it is gone')
  },
  async 'the ground of a tab glides to the one that is pressed'() {
    await go('Tabs')
    const mark = "[...document.querySelectorAll('#app *')].find(e => e.style.positionAnchor?.startsWith('--m') && e.getBoundingClientRect().x > 230 && e.getBoundingClientRect().y > 100)"
    const seen = await during(mark + '.getBoundingClientRect().x', () => press("document.querySelectorAll('[role=tab]')[1]"))
    assert(new Set(seen).size > 5, `${new Set(seen).size} places`)
    near(seen.at(-1), await js("document.querySelectorAll('[role=tab]')[1].getBoundingClientRect().x"))
  },
  async 'a part of the page has the design of its own'() {
    await go('Motion')
    const parts = await js("[...document.querySelectorAll('[data-part]')].map(e => getComputedStyle(e).backgroundColor + getComputedStyle(e).fontFamily + getComputedStyle(e).borderRadius)")
    assert(new Set(parts).size > 5, `${new Set(parts).size} looks of ${parts.length}`)
  },
  async 'what is let go glides from where the hand was'() {
    const mark = "[...document.querySelectorAll('#app *')].find(e => e.style.positionAnchor?.startsWith('--m') && e.getBoundingClientRect().x > 230 && e.getBoundingClientRect().y > 100)"
    await js(`window.mark = ${mark}; 0`)
    const at = await box('mark'), [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
    const seen = await during('mark.getBoundingClientRect().x', async () => {
      await b.mouse('mousePressed', x, y)
      for (let i = 1; i < 6; i++) await b.mouse('mouseMoved', x + i * 5, y, { buttons: 1 })
      await sleep(150)
      await b.mouse('mouseReleased', x + 25, y)
    })
    const last = seen.lastIndexOf(Math.max(...seen)), back = seen.slice(last)
    near(seen[last], at.x + 25)
    assert(new Set(back).size > 5, `${new Set(back).size} places on the way back`)
    near(back.at(-1), at.x)
  },
  async 'the keys of a document move through a page that was just opened'() {
    await b.tell('Page.navigate', { url: url + 'button' }); await sleep(300)
    await until("window.ui_web && document.querySelector('h1')?.textContent === 'Button'")
    // Beside the list of all pages, which shows this one.
    const it = "[...document.querySelectorAll('#app .scroll')].find(e => e.getBoundingClientRect().x > 230)", top = it + '.scrollTop'
    assert.equal(await js('document.activeElement.localName'), 'body')
    await key('PageDown', 34); await sleep(900); const down = await js(top), room = await js(`${it}.scrollHeight - ${it}.clientHeight`); assert(room > 100 && down >= Math.min(room, 500), `${down} of ${room}`)
    await key('Home', 36); await sleep(900); assert.equal(await js(top), 0)
    // Tab leads to what can be used, not to a box around it.
    const stops = []
    for (let i = 0; i < 6; i++) { await key('Tab', 9); stops.push(await js("document.activeElement.matches('.scroll')")) }
    assert(!stops.includes(true), `${stops}`)
  },
  async 'whoever comes back, or loads again, finds the page as far down as it was'() {
    const top = "Math.max(0, ...[...document.querySelectorAll('#app .scroll')].filter(e => e.getBoundingClientRect().x > 230).map(e => e.scrollTop))"
    const visit = async id => { await b.tell('Page.navigate', { url: url + id }); await sleep(300); await until(`window.ui_web && location.pathname === '/${id}'`) }
    const down = far => js(`(() => { const all = [...document.querySelectorAll('#app .scroll')].filter(e => e.getBoundingClientRect().x > 230 && e.scrollHeight > e.clientHeight + 200); all[0].scrollTo({ top: ${far}, behavior: 'instant' }) })()`)
    await visit('charts'); await down(1500); await sleep(300)
    await press(SIDE + ".find(e => e.textContent === 'Slider')"); await until("location.pathname === '/slider'"); await sleep(300)
    assert.equal(await js(top), 0)
    await down(150); await sleep(300)
    await js('history.back()'); await until("location.pathname === '/charts'"); await sleep(300)
    near(await js(top), 1500)
    await js('history.forward()'); await until("location.pathname === '/slider'"); await sleep(300)
    near(await js(top), 150)
    await b.reload(); await until('window.ui_web'); await sleep(200)
    near(await js(top), 150)
  },
  async 'who wants less motion has nothing glide'() {
    await b.tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await go('Accordion')
    const headers = "[...document.querySelectorAll('#app [aria-expanded]')].filter(e => { const r = e.getBoundingClientRect(); return r.x > 230 && r.y > 100 })"
    const seen = await during(headers + '[1].getBoundingClientRect().y', () => press(headers + '[1]'))
    await b.tell('Emulation.setEmulatedMedia', { features: [] })
    assert(new Set(seen).size <= 2, `${new Set(seen).size} places`)
  },
  async 'what only slides in and out fades in its place for who wants less motion, and what fades anyway does only that'() {
    await b.tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    try {
      const panel = title => `[...document.querySelectorAll('#app h2, #app [role=heading], #app span, #app p')].filter(e => e.textContent === '${title}').map(e => { let p = e, o = 1; for (let u = e; u && u.id !== 'app'; u = u.parentElement) { o *= getComputedStyle(u).opacity; if (/absolute|fixed/.test(getComputedStyle(u).position) && p === e) p = u } const r = p.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(o * 100) / 100] })[0] ?? null`
      const looks = async act => (await during(panel('About this photo'), act)).filter(Boolean)
      await go('Dialog & sheet')
      for (const act of [() => press(button('From the right')), () => key('Escape', 27)]) {
        const seen = await looks(act), places = new Set(seen.map(([x, y]) => x + ' ' + y)), steps = new Set(seen.map(s => s[2]))
        assert.equal(places.size, 1, `it moved: ${[...places]}`); assert(steps.size > 3, `it did not fade: ${[...steps]}`)
      }
      assert.equal(await js(panel('About this photo')), null)
    } finally { await b.tell('Emulation.setEmulatedMedia', { features: [] }) }
  },
  async 'a film is played, and says where it is'() {
    await go('Video')
    const film = "document.querySelector('#app video')"
    await until(film + '?.readyState > 0')
    await press(film); await until(film + '.currentTime > 0.3')
    const [turns, from] = await js(`[ui_web.page.turns.length, ${film}.currentTime]`); await sleep(1000)
    const [more, to] = await js(`[ui_web.page.turns.length, ${film}.currentTime]`)
    assert(to - from > 0.7 && more - turns > 4 && more - turns < 30, `${more - turns} frames for ${to - from} s`)
    await press(film); await until(film + '.paused')
    const now = await js(film + '.currentTime')
    await press(button('Mute')).catch(() => {})
    assert(now > 0.3)
    await b.shot(folder + '/film.png')
  },
  async 'a web page in the page is one of its own, and leaves the way back alone'() {
    await go('Web view')
    const frame = "document.querySelector('#app iframe')", before = await js('history.length')
    await until("document.querySelector('#app').textContent.includes('Garden notes')", 'its title')
    // It has no part in what is around it.
    assert.equal(await js(frame + '.contentDocument'), null)
    await press("document.querySelector('#app input[aria-label=\"Address\"]')")
    await b.tell('Input.insertText', { text: url + 'missing.html' }); await key('Enter', 13, '\r')
    await until(frame + ".src.endsWith('missing.html') && !" + button('Back') + '.disabled')
    await until(button('Load again')); await press(button('Back'))
    await until(frame + '.srcdoc'); await until("document.querySelector('#app').textContent.includes('Garden notes')")
    assert.equal(await js('history.length'), before)
    await b.shot(folder + '/web.png')
  },
  async 'what appears together comes one after the other, and goes so'() {
    await go('Animations')
    const there = button('Take them away'), gone = button('Bring them')
    const row = `(row => [...row.parentElement.children].slice([...row.parentElement.children].indexOf(row)).find(e => !e.querySelector('button')))((${there} ?? ${gone}).parentElement)`
    const playing = `[...${row}.children].map(e => e.getAnimations().filter(a => a instanceof CSSTransition))`
    const rest = () => until(`${playing}.every(all => !all.length)`, 'they rest')
    const away = () => until(`${row}.children.length === 0`, 'all are gone')
    /** Presses, and holds them all in the first frame in which one moves: how slow the machine is does not matter then, though those that go would soon be gone. When each begins and is through, in milliseconds. */
    const held = async what => {
      await until(what)
      const all = await js(`(async () => {
        ${what}.click()
        for (let i = 0; i < 600; i++) {
          await new Promise(requestAnimationFrame)
          const all = ${playing}
          if (!all.some(plays => plays.length)) continue
          window.held = all.flat()
          for (const a of window.held) a.pause()
          const last = (plays, what) => plays.length ? Math.round(Math.max(...plays.map(a => a.effect.getComputedTiming()[what]))) : null
          return [...${row}.children].map((e, i) => ({ from: last(all[i], 'delay'), to: last(all[i], 'endTime'), inert: e.inert }))
        }
      })()`)
      assert(all, 'none of them moves')
      assert.equal(all.length, 9, `${all.length} of 9 are there in the first frame`)
      assert(all.every(a => a.from !== null), `some do not move: ${JSON.stringify(all)}`)
      return all
    }
    const goOn = () => js('for (const a of window.held) a.play(); window.held = null')
    const begin = (all, when) => all.forEach((a, i) => near(a.from, when(i)))
    // As the page opens they come in turns as well. One whose turn has not come is not to be seen yet, and gone at once when it is taken away.
    await until(there); await rest()
    // From the last on they come, and from the first on they go.
    await press(button('From the last'))
    let all = await held(there)
    begin(all, i => i * 60)
    // Nobody reaches those that still wait.
    assert(all.every(a => a.inert))
    await goOn(); await away()
    all = await held(gone)
    begin(all, i => (8 - i) * 60)
    await goOn(); await rest()
    // One is through, then the next.
    await press(button('From the first')); await press(button('One is through, then the next'))
    all = await held(there)
    begin(all, i => (8 - i) * 150)
    await goOn(); await away()
    all = await held(gone)
    begin(all, i => i * 150)
    await goOn(); await rest()
    // The longest takes a second.
    await press(button('All through together'))
    // The buttons above them go, and with that these are new and come in once more.
    await until('!' + button('From the first')); await rest()
    for (const what of [there, gone]) {
      all = await held(what)
      begin(all, i => 800 - i * 100)
      for (const a of all) near(a.to, 1000)
      await goOn(); await (what === there ? away() : rest())
    }
  },
  async 'what is typed filters the side bar'() {
    await press("document.querySelector('#app input')")
    await b.tell('Input.insertText', { text: 'chart' })
    await until(SIDE + '.length < 10', 'fewer pages')
  },
  async 'on a narrow page nothing of the list lies under the bar'() {
    const wide = { width: 1200, height: 800, deviceScaleFactor: 2, mobile: false }
    await b.tell('Emulation.setDeviceMetricsOverride', { ...wide, width: 460 })
    await until(button('Gallery'), 'the way back')
    await press(button('Gallery'))
    await sleep(900)
    const covered = await js("(() => { const list = [...document.querySelectorAll('.scroll')].find(e => e.textContent.startsWith('AppsStocks')); return getComputedStyle(list.firstElementChild).paddingTop })()")
    assert(parseFloat(covered) > 90, covered)
    await b.tell('Emulation.setDeviceMetricsOverride', wide)
    await sleep(400)
  },
  async 'a shortcut goes by the place of its key where the letters are not Latin, and by the letter where they are'() {
    const said = await js(`(() => {
      // Command is Control where there is no Mac.
      const command = /Mac/.test(navigator.userAgent) ? { metaKey: true } : { ctrlKey: true }
      const page = ui_web.page, had = page.chords, was = page.poke, out = []
      page.chords = ['c', '1', ']'].map(key => ({ cmd: true, ctrl: false, alt: false, shift: false, key }))
      page.poke = (...all) => { out.push(...all.filter(p => p.is === 'Chord').map(p => p[0].key)); return true }
      // Russian, twice; French, whose digits need Shift; Dvorak, whose c is where others have i; and Dvorak's j, which is where others have c.
      for (const [key, code] of [['с', 'KeyC'], ['ъ', 'BracketRight'], ['&', 'Digit1'], ['c', 'KeyI'], ['j', 'KeyC']]) { out.push(key + '?'); document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, ...command })) }
      page.chords = had; page.poke = was; return out })()`)
    assert.deepEqual(said, ['с?', 'c', 'ъ?', ']', '&?', '1', 'c?', 'c', 'j?'])
  },
  async 'dark'() { await press(button('Dark')); await until("document.documentElement.classList.contains('dark')") },
}
// The page in a page is sent to an address that is not there.
await run(b, tests, folder, ['/missing.html'])
