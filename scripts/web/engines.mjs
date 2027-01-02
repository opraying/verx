// The website and the gallery in WebKit and Firefox, by Playwright: `scripts/web.py engines`. Everything else here asks Chrome, by its own protocol. What is tried is what other engines
// do in their own way: focus, dialogs, the way back, dragging, scrolling to a name, input methods. Arguments: the addresses of the website and of the gallery, a folder for pictures of what
// went wrong, the folder that Playwright is installed in, and which engines if not both.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cuts } from './cuts.mjs'

const [site, gallery, folder, from, ...only] = process.argv.slice(2)
const playwright = createRequire(from + '/')('playwright')
mkdirSync(folder, { recursive: true })
const WIDE = { width: 1440, height: 900 }, NARROW = { width: 420, height: 860 }
/** How far the heading `id` is from where the page that it is in begins, below a bar that stays there. */
const place = id => { const e = document.getElementById(id); if (!e) return 9999; let up = e; while (up && !(up.scrollHeight > up.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(up).overflowY))) up = up.parentElement; return Math.abs(e.getBoundingClientRect().top - (up ? up.getBoundingClientRect().top + (parseFloat(getComputedStyle(up).scrollPaddingTop) || 0) : 0)) }

/** Each: its name, and what is done with `p`, a page of Playwright. They come one after the other in one page. */
const website = (p, go, size, said) => {
  const button = name => p.getByRole('button', { name }).first(), heading = async (id, hash = '#' + id) => { await p.waitForFunction(h => location.hash === h && !location.search, hash); await p.waitForFunction(`(${place})(${JSON.stringify(id)}) < 2`).catch(async () => assert.fail(`${id} is ${await p.evaluate(`(${place})(${JSON.stringify(id)})`)} away in ${p.url()}`)) }
  return {
    async 'a button is pressed'() { await go('docs/components/button'); await button('Save changes').click(); await p.getByText('Pressed 1 times').first().waitFor() },
    async 'what is typed into a field changes the example'() { const f = p.getByRole('textbox', { name: 'Label' }).first(); await f.click(); await f.fill('Send it'); await p.keyboard.press('Enter'); await button('Send it').waitFor() },
    async 'that is undone'() { await button('Undo').click(); await button('Save changes').waitFor() },
    async 'a sheet opens, and closes with Escape'() {
      await go('docs/components/sheet'); await button('Open filters').click()
      const d = p.getByRole('dialog').first(); await d.waitFor(); await p.waitForTimeout(700)
      await p.keyboard.press('Escape'); await d.waitFor({ state: 'detached' })
    },
    async 'one of a list is chosen by keys'() {
      await go('docs/components/select'); await p.getByRole('combobox').nth(1).focus(); await p.keyboard.press('Enter'); await p.getByRole('option').first().waitFor()
      await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.getByRole('option').first().waitFor({ state: 'detached' })
    },
    async 'light becomes dark'() {
      const ground = () => p.evaluate(() => getComputedStyle(document.querySelector('#app [role=banner]')).backgroundColor + document.documentElement.className), was = await ground()
      await p.locator('#app [role=banner]').getByRole('button', { name: /dark|light|theme/i }).first().click()
      for (let i = 0; await ground() === was; i++) { assert(i < 40, 'nothing changed'); await p.waitForTimeout(50) }
    },
    async 'a link leads on, and the browser back and forward'() {
      const title = name => p.waitForFunction(n => [...document.querySelectorAll('#app h1')].filter(e => e.checkVisibility() && !e.closest('[data-leaving]')).map(e => e.textContent).join() === n, name)
      await go('docs/getting-started'); await p.evaluate(() => { window['was here'] = true })
      await p.locator('#app a[href$="/docs/project-structure"]').last().click(); await p.waitForURL('**/docs/project-structure'); await title('Project structure and packages')
      await p.goBack(); await p.waitForURL('**/docs/getting-started'); await title('Getting started')
      await p.goForward(); await p.waitForURL('**/docs/project-structure'); await title('Project structure and packages')
      assert.equal(await p.evaluate(() => window['was here']), true, 'nothing was loaded again')
    },
    async 'the address of a heading leads to it, also as it was written before'() {
      for (const to of ['docs/fx#choose-a-channel', 'docs/fx?at=choose-a-channel']) { await go('pricing'); await go(to); await heading('choose-a-channel') }
    },
    async 'a link to a heading leads there, and back and forward go through them'() {
      await go('docs/project-structure')
      // The one beside a heading, which is there on every screen.
      for (const id of ['images', 'add-a-dependency']) { await p.locator(`#app a[aria-label][href="/docs/project-structure#${id}"]`).first().evaluate(e => e.click()); await heading(id) }
      await p.goBack(); await heading('images'); await p.goForward(); await heading('add-a-dependency')
      await p.reload(); await p.waitForFunction('window.ui_web?.page.tree'); await heading('add-a-dependency')
    },
    async 'the search finds something'() {
      await p.keyboard.press('ControlOrMeta+k'); await p.waitForTimeout(500)
      if (!await p.getByRole('dialog').count()) await button(/search/i).click()
      await p.getByRole('dialog').first().waitFor(); await p.keyboard.type('number roller', { delay: 30 }); await p.getByRole('dialog').getByText('Number roller').first().waitFor()
    },
    // Whether a script that did not come tells its element so is up to the engine: nothing asks for it again otherwise.
    async 'a page whose script was lost on the way asks for it once more, and no more than that'() {
      const which = /\/ui_web\.js/, again = []
      let found = true
      await p.route(which, r => { const more = r.request().url().endsWith('?again'); if (more) again.push(r.request().url()); return more && found ? r.continue() : r.abort('connectionreset') })
      try {
        await go('docs/components/button'); await button('Save changes').click(); await p.getByText('Pressed 1 times').first().waitFor(); assert.equal(again.length, 1)
        found = false; again.length = 0
        await p.goto(site + 'docs/components/button'); await p.waitForTimeout(3500); assert.equal(again.length, 1); assert.equal(await p.evaluate(() => window.ui_web), undefined)
        // Firefox tells of the second time too, and so it should.
        said.splice(0, said.length, ...said.filter(s => !/dynamically imported module|module script failed/.test(s)))
      } finally { await p.unroute(which) }
    },
  }
}
/** What is left of fine stripes behind the glass whose text begins so: how far the lightest point of a line above its words is from the darkest, of 255. */
const stripes = async (p, title) => {
  const e = p.locator('#app .glass', { hasText: title }).first()
  await e.evaluate(e => { e.parentElement.style.backgroundImage = 'repeating-linear-gradient(90deg, #000 0 4px, #fff 4px 8px)'; e.scrollIntoView({ block: 'center', behavior: 'instant' }) }); await p.waitForTimeout(300)
  const r = await e.boundingBox(), shot = await p.screenshot({ clip: { x: r.x + r.width / 4, y: r.y + 3, width: r.width / 2, height: 2 } })
  return p.evaluate(async data => {
    const i = new Image(); i.src = 'data:image/png;base64,' + data; await i.decode()
    const c = Object.assign(document.createElement('canvas'), { width: i.width, height: 1 }).getContext('2d'); c.drawImage(i, 0, 0)
    const all = [...c.getImageData(0, 0, i.width, 1).data].filter((_, n) => n % 4 === 1)
    return Math.max(...all) - Math.min(...all)
  }, shot.toString('base64'))
}
/** The ground of each glass by its first words, as red, green, blue and how much of it there is, of 255. */
const grounds = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#app .glass')].map(e => {
  const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(e).backgroundColor; c.fillRect(0, 0, 1, 1)
  return [e.innerText.split('\n')[0], [...c.getImageData(0, 0, 1, 1).data]]
})))
const like = (got, want, what) => assert(got?.every((n, i) => Math.abs(n - want[i]) < 4), `${what} is ${got}, not ${want}`)
const examples = (p, go) => {
  const button = name => p.getByRole('button', { name }).first(), middle = async e => { const r = await e.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
  const drag = async (x, y, dx, dy) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 8 }) }
  /** Down at the first place, and over the others. */
  const way = async ([x, y], ...rest) => { await p.mouse.move(x, y); await p.mouse.down(); for (const to of rest) await p.mouse.move(...to, { steps: 6 }) }
  /** Card "From one place to another" of the gestures: where its pears are, how far it is to the other side, what shows them at the pointer, and how many sides are lit as its target. */
  const crates = async () => {
    const pears = "[...document.querySelectorAll('#app [data-drag=rests]')].find(e => e.innerText.startsWith('Pears'))", x = pears + '.getBoundingClientRect().x'
    await p.evaluate(pears + ".scrollIntoView({ block: 'center', behavior: 'instant' })"); await p.waitForTimeout(300)
    return {
      x, at: await p.evaluate(pears + '.getBoundingClientRect().toJSON()'), wide: await p.evaluate(pears + '.parentElement.getBoundingClientRect().width') + 12,
      picture: `[...document.querySelectorAll('.label')].filter(e => e.textContent === 'Pears' && !${pears}.contains(e)).map(e => e.parentElement.getBoundingClientRect())`,
      // The names of classes are short in what is published, so by the color of their edges.
      lit: `new Set([...${pears}.parentElement.parentElement.children].map(e => getComputedStyle(e).borderTopColor)).size - 1`,
    }
  }
  return {
    async 'a dialog has the focus, what is behind it cannot be reached, and Return saves'() {
      await go('sheet'); await button(/^Rename/).click()
      await p.waitForFunction("document.activeElement.localName === 'input' && document.querySelector('#app > [inert]')")
      await p.keyboard.insertText('Elsewhere'); await p.keyboard.press('Enter')
      await p.getByRole('dialog').waitFor({ state: 'detached' }); await p.waitForFunction("document.querySelector('#app').textContent.includes('Elsewhere') && !document.querySelector('#app > [inert]')")
    },
    async 'a text is cut in the middle and at the start'() { await go('text'); await cuts(what => p.evaluate(what)) },
    async 'a slider follows the pointer'() {
      await go('slider'); const s = p.getByRole('slider').first(), [x, y] = await middle(s), words = () => s.evaluate(e => e.parentElement.parentElement.textContent), was = await words()
      await drag(x, y, 40, 0); await p.mouse.up()
      for (let i = 0; await words() === was; i++) { assert(i < 40, 'it has the same value'); await p.waitForTimeout(50) }
    },
    async 'what is dragged goes along, selects nothing, and Escape takes it back'() {
      await go('gestures'); const card = button('Card'), [x, y] = await middle(card)
      await drag(x, y, 60, 90)
      const [there, down] = await middle(card); assert(Math.abs(there - x - 60) < 2 && Math.abs(down - y - 90) < 2, `it is at ${there - x}, ${down - y}`)
      assert.equal(await p.evaluate(() => String(getSelection())), '')
      await p.keyboard.press('Escape'); await p.waitForTimeout(1500); const [back] = await middle(card); assert(Math.abs(back - x) < 2, `it is ${back - x} away`); await p.mouse.up()
    },
    async 'something is dragged to another place with its picture, and Escape leaves it where it was'() {
      await go('gestures'); const { at, wide, picture, lit, x } = await crates()
      await way([at.x + 30, at.y + 18], [at.x + 70, at.y + 28], [at.x + 30 + wide, at.y + 38])
      await p.waitForFunction(picture + '.length === 1'); assert.equal(await p.evaluate(lit), 1); assert.equal(await p.evaluate(() => String(getSelection())), '')
      const shown = await p.evaluate(picture + '[0].x'); assert(Math.abs(shown - at.x - wide) < 2, `the picture is at ${shown - at.x}, not ${wide}`)
      await p.keyboard.press('Escape'); await p.waitForFunction(picture + '.length === 0'); await p.mouse.up(); assert(Math.abs(await p.evaluate(x) - at.x) < 2); assert.equal(await p.evaluate(lit), 0)
      await way([at.x + 30, at.y + 18], [at.x + 70, at.y + 28], [at.x + 30 + wide, at.y + 38]); await p.mouse.up()
      await p.waitForFunction(`${x} > ${at.x + 100}`); assert.equal(await p.evaluate(picture + '.length'), 0); assert.equal(await p.evaluate(lit), 0)
    },
    async 'something is dragged out of a popover, over which its picture lies, and that stays open'() {
      await go('gestures'); const { at, lit } = await crates(), all = "[...document.querySelectorAll('#app [data-drag=rests]')]", figs = all + ".find(e => e.innerText.startsWith('Figs'))"
      await button('The store').evaluate(e => e.click()); await p.waitForFunction(figs + "?.closest(':popover-open') != null"); await p.waitForTimeout(400)
      const r = await p.evaluate(figs + '.getBoundingClientRect().toJSON()'), from = [r.x + r.width / 2, r.y + r.height / 2], shown = "[...document.querySelectorAll(':popover-open')].filter(e => /^Figs/.test(e.innerText) && !e.contains(" + figs + "))"
      await way(from, [from[0] + 20, from[1] + 4], [at.x + 40, at.y + 20])
      await p.waitForFunction(shown + '.length === 1'); assert.equal(await p.evaluate(lit), 1)
      await p.mouse.up(); await p.waitForFunction(shown + '.length === 0'); await p.waitForFunction(figs + "?.closest(':popover-open') === null")
      assert.equal(await p.evaluate(all + ".find(e => e.innerText.startsWith('Cherries')).closest(':popover-open') !== null"), true)
    },
    async 'glass blurs what is behind it, and its ground goes by the letters where it is clear'() {
      await go('styles'); const all = await grounds(p)
      // As the page was written, so the app has it.
      assert.deepEqual(await p.evaluate('ui_web.page.dom.differs'), [])
      like(all.Weather, [255, 255, 255, 153], 'the ground of usual glass'); like(all.Clear, [0, 0, 0, 140], 'that of clear glass below white letters')
      like(await p.locator('#app .glass', { hasText: 'Clear' }).first().evaluate(async e => {
        e.style.color = '#000'; const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(e).backgroundColor; c.fillRect(0, 0, 1, 1); e.style.color = ''; return [...c.getImageData(0, 0, 1, 1).data]
      }), [255, 255, 255, 140], 'and below black ones')
      const blur = title => p.locator('#app .glass', { hasText: title }).first().evaluate(e => { const s = getComputedStyle(e); return s.backdropFilter ?? s.webkitBackdropFilter })
      assert.equal(await blur('Weather'), 'blur(20px) saturate(1.6)'); assert.equal(await blur('Clear'), 'blur(6px) saturate(1.2)')
      // Without a window neither engine of Playwright 1.66 draws that on any page. Where one does, it is looked at.
      const usual = await stripes(p, 'Weather'), clear = await stripes(p, 'Clear')
      await p.evaluate(() => { document.body.innerHTML = '<div id="app"><div style="padding:40px"><div class="glass" style="width:300px;height:100px;background:rgb(255 255 255/60%);backdrop-filter:blur(20px)">Bare</div></div></div>' })
      if (await stripes(p, 'Bare') > 60) return console.log('     this browser draws no blur behind anything here: only the style was compared')
      assert(usual < 12, `stripes of ${usual} are seen through glass`); assert(clear < 40, `stripes of ${clear} are seen through clear glass`)
    },
    async 'menus, lists, dates and colors lie beside what opens them, and in the window'() {
      // By the name that the page gave the two: how far one is from the other, and whether it is all in sight.
      const lies = () => p.evaluate(() => {
        const { page } = window.ui_web, all = [...page.dom.at.values()].filter(e => e.hasAttribute('popover') && e.checkVisibility() && !e.hasAttribute('data-leaving'))
        return all.flatMap(e => {
          const to = document.querySelector('[data-u="' + /position-anchor:--a(\w+)/.exec(page.dom.specOf(e)?.attrs.style ?? '')?.[1] + '"]')
          if (!to) return []
          const a = to.getBoundingClientRect(), r = e.getBoundingClientRect(), gap = (from, till, start, end) => Math.max(0, start - till, from - end)
          return [{ far: Math.round(Math.hypot(gap(a.left, a.right, r.left, r.right), gap(a.top, a.bottom, r.top, r.bottom))), out: Math.round(Math.max(0, -r.left, -r.top, r.right - innerWidth, r.bottom - innerHeight)), room: r.width <= innerWidth && r.height <= innerHeight,
            over: Math.min(a.right, r.right) - Math.max(a.left, r.left) > 2 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 2, fits: Math.max(a.top, innerHeight - a.bottom) >= r.height + 4 }]
        })
      })
      for (const path of ['menu', 'select', 'date-picker', 'color-picker']) {
        await go(path)
        const openers = p.locator('#app [aria-haspopup]:visible, #app [aria-expanded=false]:visible'), many = Math.min(12, await openers.count())
        let seen = 0
        for (let i = 0; i < many; i++) {
          // What cannot be pressed now is none of them.
          if (!await openers.nth(i).click({ timeout: 1500 }).then(() => true, () => false)) continue
          // They grow as they come. A browser without a window may draw no frame for a while, so nobody waits for that.
          await p.waitForTimeout(250); await p.evaluate(() => { for (const a of document.getAnimations()) if (a.effect?.target?.closest?.('[popover]') && Number.isFinite(a.effect.getComputedTiming().endTime)) a.finish() })
          let all = await lies()
          for (let k = 0; k < 40 && all.some(x => x.far >= 16 || x.room && x.out >= 2); k++) { await p.waitForTimeout(50); all = await lies() }
          for (const x of all) { assert(x.far < 16, `${path}, number ${i}: ${x.far} away from what opened it`); assert(!x.room || x.out < 2, `${path}, number ${i}: ${x.out} out of the window`); assert(path !== 'date-picker' || !x.over || !x.fits, `${path}, number ${i}: over what opened it`) }
          seen += all.length
          await p.keyboard.press('Escape'); await p.waitForTimeout(300)
        }
        assert(seen > 0, 'nothing opened on ' + path)
      }
    },
    async 'the right button on what is in a button asks that button, and the tones of a hand have the focus'() {
      await go('emoji-picker'); const field = p.getByRole('textbox', { name: 'Search emoji' }).last(); await field.fill('raised')
      const tones = p.getByRole('radiogroup', { name: 'Skin tone' }), hands = p.locator('#app [aria-label^="raised hands"]').last()
      await hands.click({ button: 'right' }); await tones.waitFor(); await p.waitForFunction("document.activeElement.getAttribute('role') === 'radio'")
      await p.keyboard.press('Escape'); await tones.waitFor({ state: 'detached' })
      await field.focus(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Alt+ArrowDown'); await tones.waitFor()
      await p.keyboard.press('Home'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await tones.waitFor({ state: 'detached' })
      await p.locator('#app [aria-label="raised hands, light skin tone"]').last().waitFor()
    },
    async 'a dialog without a field that a press opened has the focus itself, and what was pressed has it back'() {
      await go('sheet'); const opens = button('Show the plan'); await opens.click()
      await p.waitForFunction("document.activeElement?.getAttribute('role') === 'dialog'"); await p.keyboard.press('Escape')
      await p.getByRole('dialog').waitFor({ state: 'detached' }); await p.waitForFunction("document.activeElement?.textContent === 'Show the plan'")
    },
    async 'a list that opens at its end is there at once, and goes to a row that was not made yet'() {
      const log = p.locator('#app [aria-label=Log]'), end = () => log.evaluate(e => e.scrollHeight - e.clientHeight - e.scrollTop)
      await go('list'); assert(await end() < 2, `it is ${await end()} from its end`)
      const above = n => log.evaluate((e, n) => { const row = [...e.querySelectorAll('*')].find(x => !x.children.length && x.textContent === n); return row ? row.getBoundingClientRect().y - e.getBoundingClientRect().y : null }, n)
      await button('Line 500 at the top').click(); await p.waitForTimeout(1200)
      const at = await above('500'); assert(at !== null && at >= 0 && at < 12, `line 500 is at ${at}`)
      await button('To the end').click(); await p.waitForTimeout(1500); assert(await end() < 2, `it is ${await end()} from its end`)
      // More comes while it is on its way.
      await button('Let lines come').click(); await p.waitForTimeout(3000); await button('Stop the lines').click(); await p.waitForTimeout(1200); assert(await end() < 2, `with new lines it is ${await end()} from its end`)
      // Who scrolls up stays there.
      await log.hover(); await p.mouse.wheel(0, -300); await p.waitForTimeout(800); const up = await end(); assert(up > 100, 'the wheel did nothing')
      await button('Let lines come').click(); await p.waitForTimeout(1500); await button('Stop the lines').click(); assert(await end() >= up, 'it was taken along')
    },
    async 'whoever comes back, or loads again, finds the page as far down as it was'() {
      const reel = () => [...document.querySelectorAll('#app .scroll')].filter(e => e.getBoundingClientRect().x > 230 && e.scrollHeight > e.clientHeight + 100)[0]
      const down = far => p.evaluate(`(${reel})().scrollTo({ top: ${far}, behavior: 'instant' })`), top = async far => { await p.waitForFunction(`Math.abs(((${reel})()?.scrollTop ?? -99) - ${far}) < 2`, null, { timeout: 4000 }).catch(async () => assert.fail(`it is at ${await p.evaluate(`(${reel})()?.scrollTop`)} and not at ${far}`)) }
      await go('charts'); await down(900); await p.waitForTimeout(400)
      await p.locator('#app button:visible', { hasText: /^Slider$/ }).first().click(); await p.waitForURL('**/slider'); await p.waitForTimeout(400); await top(0)
      await down(120); await p.waitForTimeout(400)
      await p.goBack(); await p.waitForURL('**/charts'); await top(900)
      await p.goForward(); await p.waitForURL('**/slider'); await top(120)
      // Firefox before 162 begins a new entry when Playwright loads a page again, and none when the page does.
      await p.evaluate(() => { delete window['ui_web']; setTimeout(() => location.reload(), 50) }); await p.waitForFunction('window.ui_web?.page.tree'); await top(120)
    },
    async 'dark is dark'() {
      await go('button'); const ground = () => p.evaluate(() => [document.documentElement.classList.contains('dark'), getComputedStyle(document.querySelector('#app')).backgroundColor, getComputedStyle(document.querySelector('h1')).color].join(' ')), was = await ground()
      await button('Dark').click(); await p.waitForFunction("document.documentElement.classList.contains('dark')"); await p.waitForTimeout(400)
      const now = await ground(); assert.notEqual(now.split(' ').slice(1).join(), was.split(' ').slice(1).join())
    },
    // Playwright has no input method. These are the events of one, in the order of each engine: WebKit ends the word after the last input, and Firefox before it.
    async 'nobody touches a word that is being composed, and the app hears it when it is there'() {
      await go('button'); const f = p.locator('#app input:visible').first(); await f.click()
      const says = (what, words, last) => f.evaluate((e, [what, words, last]) => {
        const word = kind => e.dispatchEvent(new CompositionEvent(kind, { data: words, bubbles: true }))
        const put = busy => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, words); e.dispatchEvent(new InputEvent('input', { data: words, inputType: 'insertCompositionText', isComposing: busy, bubbles: true })) }
        if (what === 'begins') word('compositionstart')
        if (what !== 'ends') { word('compositionupdate'); put(true) } else if (last) { word('compositionend'); put(false) } else { put(true); word('compositionend') }
      }, [what, words, last])
      const rows = () => p.evaluate(() => document.querySelector('#app').textContent.length), all = await rows()
      for (const [what, words] of [['begins', 's'], ['goes on', 'sli'], ['goes on', 'slide']]) { await says(what, words); await p.waitForTimeout(150); assert.equal(await f.inputValue(), words) }
      await says('ends', 'slider', p.context().browser().browserType().name() === 'firefox'); await p.waitForTimeout(400)
      assert.equal(await f.inputValue(), 'slider'); assert(await rows() < all, 'the list beside the page is as long as before'); await p.getByText('Slider', { exact: true }).first().waitFor()
    },
  }
}

let bad = 0
for (const name of only.length ? only : ['webkit', 'firefox']) {
  const b = await playwright[name].launch()
  console.log(`${name} ${b.version()}`)
  for (const [app, url, size, tests] of [['the website', site, WIDE, website], ['the website', site, NARROW, website], ['the gallery', gallery, WIDE, examples]]) {
    const c = await b.newContext({ viewport: size, deviceScaleFactor: 2 }), p = await c.newPage(), said = []
    p.setDefaultTimeout(10000)
    p.on('pageerror', e => said.push(e.stack ?? e.message))
    const go = async at => { await p.goto(url + at); await p.waitForFunction('window.ui_web?.page.tree', null, { timeout: 20000 }); await p.waitForTimeout(400) }
    for (const [what, f] of Object.entries(tests(p, go, size, said))) {
      said.length = 0
      const which = `${name} ${size.width}, ${app}: ${what}`
      try { await f(); assert.equal(said.join('\n'), '', 'the page says that something went wrong'); console.log('ok   ' + which) } catch (e) {
        bad++; console.log(`BAD  ${which}\n     ${e.message}`)
        await p.screenshot({ path: `${folder}/${which.replace(/\W+/g, '-')}.png` }).catch(() => {})
      }
    }
    await c.close()
  }
  await b.close()
  // Firefox can be told to have no blur: the veil alone has to do then.
  if (name === 'firefox') {
    const plain = await playwright[name].launch({ firefoxUserPrefs: { 'layout.css.backdrop-filter.enabled': false } }), p = await (await plain.newContext({ viewport: WIDE })).newPage(), which = name + ', the gallery: glass is nearly closed where there is no blur'
    try {
      await p.goto(gallery + 'styles'); await p.waitForFunction('window.ui_web?.page.tree', null, { timeout: 20000 }); await p.waitForTimeout(400)
      assert.equal(await p.evaluate(() => CSS.supports('backdrop-filter', 'blur(1px)')), false, 'this Firefox blurs all the same')
      const all = await grounds(p); like(all.Weather, [255, 255, 255, 230], 'the ground of usual glass'); like(all.Clear, [0, 0, 0, 140], 'that of clear glass'); console.log('ok   ' + which)
    } catch (e) { bad++; console.log(`BAD  ${which}\n     ${e.message}`) }
    await plain.close()
  }
}
process.exit(bad ? 1 : 0)