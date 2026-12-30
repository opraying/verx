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
const website = (p, go, size) => {
  const button = name => p.getByRole('button', { name }).first(), heading = async (id, hash = '#' + id) => { await p.waitForFunction(h => location.hash === h && !location.search, hash); await p.waitForFunction(`(${place})(${JSON.stringify(id)}) < 2`) }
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
  }
}
const examples = (p, go) => {
  const button = name => p.getByRole('button', { name }).first(), middle = async e => { const r = await e.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
  const drag = async (x, y, dx, dy) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 8 }) }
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
  for (const [app, url, size, tests] of [['the website', site, WIDE, website], ['the website', site, NARROW, website], ['the gallery', gallery, WIDE, examples]]) {
    const c = await b.newContext({ viewport: size, deviceScaleFactor: 2 }), p = await c.newPage(), said = []
    p.setDefaultTimeout(10000)
    p.on('pageerror', e => said.push(e.stack ?? e.message))
    const go = async at => { await p.goto(url + at); await p.waitForFunction('window.ui_web?.page.tree', null, { timeout: 20000 }); await p.waitForTimeout(400) }
    for (const [what, f] of Object.entries(tests(p, go, size))) {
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
}
process.exit(bad ? 1 : 0)