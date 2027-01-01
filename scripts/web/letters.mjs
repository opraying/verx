// Letters as large as the user wants them in the settings of the browser, with the gallery as somebody wrote it beforehand: `scripts/web.py test`. Arguments: the address, and a folder.
import assert from 'node:assert/strict'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { near, open, run, sleep } from './browser.mjs'

const [url, folder] = process.argv.slice(2), profile = folder + '/letters'
rmSync(profile, { recursive: true, force: true })
mkdirSync(profile + '/Default', { recursive: true })
writeFileSync(profile + '/Default/Preferences', JSON.stringify({ webkit: { webprefs: { default_font_size: 32 } } }))
const b = await open(url, folder, { profile }), { js } = b
/** How high the first of these is in each frame, from the first on. */
const frames = async (path, what) => {
  const { identifier } = await b.tell('Page.addScriptToEvaluateOnNewDocument', { source: `{const s=window.high=[],f=()=>{const e=${what};if(e)s.push([Math.round(e.getBoundingClientRect().height),!!window.ui_web?.page.tree]);requestAnimationFrame(f)};requestAnimationFrame(f)}` })
  await js(`void (location.href = ${JSON.stringify(url + path)})`)
  await sleep(500)
  await b.until('window.ui_web?.page.tree')
  await sleep(1500)
  await b.tell('Page.removeScriptToEvaluateOnNewDocument', { identifier })
  const all = await js('high')
  assert(all.length > 3, 'nothing was seen')
  return all
}
/** Those with a text that is higher than they are. */
const low = what => js(`[...document.querySelectorAll(${JSON.stringify(what)})].filter(e => e.checkVisibility() && e.textContent.trim()).flatMap(e => { const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect().height, h = e.getBoundingClientRect().height; return t > h + 1 ? [e.textContent.trim().slice(0, 30) + ' ' + Math.round(t) + ' in ' + Math.round(h)] : [] })`)
const save = `[...document.querySelectorAll('#app button')].find(e => e.textContent.trim() === 'Save')`

await run(b, {
  async 'letters and controls are as large as the user wants them, from the first moment'() {
    const all = await frames('button', save)
    assert.equal(await js(`(e => { while (e.firstElementChild) e = e.lastElementChild; return getComputedStyle(e).fontSize })(${save})`), '28px')
    assert.equal(new Set(all.map(([high]) => high)).size, 1, 'it changes: ' + JSON.stringify(all.filter(([h], i) => h !== all[i - 1]?.[0])))
    assert.deepEqual(await low('#app button'), [])
  },
  async 'the rows of a table have room for them'() {
    const all = await frames('data-table', `document.querySelector('[role=row]')`)
    console.log('     rows from ' + [...new Set(all.map(([high, app]) => high + (app ? ' with the app' : ' before')))].join(', '))
    assert.deepEqual(await low('#app [role=row], #app [role=gridcell], #app [role=columnheader]'), [])
  },
  async 'the app hears of it when that changes'() {
    await js("void (document.documentElement.style.fontSize = '16px')")
    await sleep(600)
    assert.equal(await js("document.documentElement.classList.contains('large-text')"), false)
    near(await js("Math.max(...[...document.querySelectorAll('[role=row]')].slice(0, 5).map(e => e.getBoundingClientRect().height))"), 32)
  },
}, folder)
