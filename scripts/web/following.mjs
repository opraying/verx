// Lines to a server that stay open, in a page of a real browser: `scripts/web.py following`. Arguments: the folder of the app, and one for the test. `WITHOUT=new` as elsewhere.
import assert from 'node:assert/strict'
import { availableParallelism, loadavg } from 'node:os'
import { helpers, open, run, sleep } from './browser.mjs'
import { serve } from './telling_server.mjs'

const [app, folder] = process.argv.slice(2), { now, port } = await serve(app)
const b = await open(`http://127.0.0.1:${port}/`, folder), { button } = helpers(b)
const TEXT = `(/last .*?\\./.exec(document.querySelector('#app').textContent)?.[0] ?? '')`
const text = () => b.js(TEXT), last = async () => Number(/last (\d+)/.exec(await text())[1])
const go = name => b.press(button(name)), fresh = async () => { await b.reload(); await b.until('window.ui_web?.page.tree', 'the page') }
const soon = async (what, is, ms = 5000) => { for (const t = Date.now(); !await is(); await sleep(20)) if (Date.now() - t > ms) throw new Error(`never: ${what}: ${await text().catch(() => '')}, ${JSON.stringify(now)}`) }

const tests = {
  async 'two hundred words come, none is lost or comes twice'() {
    await go('Words')
    await soon('all of them', async () => (await text()).includes('ended finished'), 20000)
    assert.equal(await text(), 'last 200, wrong 0, ended finished.')
    assert.equal(now.words, 1)
  },
  async 'who leaves closes the line, and comes back to where it was'() {
    await fresh()
    await go('Steady')
    await soon('some', async () => await last() > 20)
    await go('Leave')
    await soon('the end of the line', () => now.open === 0, 1000)
    const had = await last()
    await sleep(300)
    assert.equal(await last(), had)
    await go('Steady')
    await soon('all of them', async () => (await text()).includes('ended finished'), 20000)
    assert.equal(await text(), 'last 200, wrong 0, ended finished.')
    assert.equal(now.steady[1], had)
  },
  async 'a tab that nobody sees hears all of it, and as fast'() {
    await fresh()
    await go('Steady')
    await soon('the first', async () => await last() > 0)
    const start = Date.now(), first = await last()
    await soon('all of them', async () => (await text()).includes('ended finished'), 60000)
    const seen = (Date.now() - start) / (200 - first)
    await fresh()
    now.steady = []
    await go('Steady')
    await soon('the first', async () => await last() > 0)
    const other = await b.tab('about:blank')
    await other.tell('Page.bringToFront')
    await b.until('document.hidden', 'a tab that is hidden')
    // A browser holds back the timers and the frames of a page that nobody sees, so nothing that is said may wait for one.
    await b.js('window.frames_seen = 0; window.timers = 0; { const f = () => { window.frames_seen++; requestAnimationFrame(f) }; requestAnimationFrame(f); const was = window.setTimeout; window.setTimeout = (...a) => { window.timers++; return was(...a) } } 0')
    await b.tell('Performance.enable', { timeDomain: 'threadTicks' })
    const worked = async () => (await b.tell('Performance.getMetrics')).metrics.find(m => m.name === 'TaskDuration').value * 1000
    const began = Date.now(), from = await last(), before = await worked(), over = async () => (await text()).includes('ended finished')
    try {
      assert(from < 150, 'it was hidden too late')
      // On a Mac such a page has the lowest priority of all, and gets hardly any time while the machine is busy: 3 ms of work take half a second. Then some of them are enough, and the others come in sight.
      await soon('as many as show how it goes', async () => await over() || Date.now() - began > 10_000 && await last() - from >= 20, 60000)
      const took = Date.now() - began, n = await last() - from, { frames, timers } = await b.js('({ frames: window.frames_seen, timers: window.timers })'), work = (await worked() - before) / n
      assert(frames < 3, `it drew ${frames} frames`)
      assert(timers < n / 4, `it waited for ${timers} timers, for ${n}`)
      assert(work < 10, `${work.toFixed(1)} ms of work for each`)
      // Only a machine that has time says something by how long it takes.
      const calm = loadavg()[0] < availableParallelism()
      if (calm) assert(took < n * Math.max(25, seen * 3) + 1000, `it took ${took} ms for ${n}, and ${seen.toFixed(1)} for each in sight`)
      console.log(`     ${(took / n).toFixed(1)} ms for each and ${seen.toFixed(1)} in sight, ${work.toFixed(1)} of work, ${timers} timers${calm ? '' : ', on a busy machine'}`)
      if (!await over()) { await b.tell('Page.bringToFront'); await soon('the others', over, 60000) }
      assert.equal(await text(), 'last 200, wrong 0, ended finished.')
    } finally { await b.tell('Page.bringToFront'); await other.leave() }
  },
  async 'a line begins anew when somebody comes back to the tab'() {
    await fresh()
    now.quiet = []
    await go('Quiet')
    await soon('the first', async () => await last() === 1)
    const other = await b.tab('about:blank')
    await other.tell('Page.bringToFront')
    await b.until('document.hidden', 'a tab that is hidden')
    await b.tell('Page.bringToFront')
    await soon('another line', () => now.quiet.length === 2 && now.open === 1)
    assert.deepEqual(now.quiet, [0, 1])
    await other.leave()
  },
  async 'who goes to another page closes the line, and it comes back with the page'() {
    now.quiet = []
    await b.js("window.was = true; location.href = '/empty'")
    await b.until("document.title === 'Elsewhere'")
    await soon('the end of the line', () => now.open === 0, 3000)
    await b.js('setTimeout(() => history.back()); 0')
    await b.until('window.ui_web?.page.tree', 'the page')
    // Either the same page, which the browser kept, or a new one.
    const kept = await b.js('!!window.was')
    console.log(kept ? '     the browser kept the page' : '     the browser made the page anew')
    if (!kept) await go('Quiet')
    await soon('a line', () => now.open === 1 && now.quiet.length === 1)
    await soon('what it says', async () => await last() === 1)
    await go('Leave')
    await soon('its end', () => now.open === 0, 1000)
  },
  async 'an app that ends of what a line said leaves no line behind'() {
    await fresh()
    await go('Bad')
    await soon('the line', () => now.bad === 1)
    await soon('the end of the line', () => now.open === 0, 3000)
    await sleep(500)
    assert.equal(now.bad, 1)
    // It says so on the console once, which is what this is about.
    const said = b.logs.splice(0)
    assert(said.length > 0 && said.length < 4, `${said.length} times: ${said[0]}`)
  },
}
await run(b, tests, folder)