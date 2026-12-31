// What moves is filmed frame by frame and judged: see reel.mjs. One scene for each way of moving; how things look is not asked here. Arguments: the address of the gallery, and a folder for pictures.
import assert from 'node:assert/strict'
import { helpers, open, run, sleep } from './browser.mjs'
import { film, judge, tap, told } from './reel.mjs'

const [url, folder] = process.argv.slice(2)
const b = await open(url, folder)
const { js, until } = b, { button, key, box } = helpers(b)
const go = async id => { await b.tell('Page.navigate', { url: url + id }); await sleep(300); await until(`window.ui_web?.page.tree && location.pathname === '/${id}'`, 'the page ' + id); await sleep(700) }
const here = what => `[...document.querySelectorAll('#app ${what}')].filter(e => { const r = e.getBoundingClientRect(); return r.x > 230 && r.y > 60 && r.width })`
const see = async what => { await js(`(${what}).scrollIntoView({ block: 'center', behavior: 'instant' })`); await sleep(250) }
const press = what => () => tap(b, what), escape = () => key('Escape', 27)
/** Films and finds nothing wrong. `plays`: what has to have moved, or the film shows nothing. */
const right = async (plays, acts, how) => {
  const seen = await film(b, '#app', acts)
  assert(plays.every(p => Object.keys(seen.played).some(k => k.split('+').includes(p))), `${plays} did not play, but ${Object.keys(seen.played)}`)
  const wrong = judge(seen, how)
  assert.equal(wrong.length, 0, told(wrong).join('\n'))
  return seen
}

const tests = {
  async 'the judge sees what is wrong'() {
    await go('tabs')
    const kinds = async (words, how) => {
      await js(`document.querySelector('#app').insertAdjacentHTML('beforeend', '<div id=wrong style="position:fixed;left:300px;top:300px;width:80px;height:40px;background:red">word</div>'); 0`)
      const seen = await film(b, '#wrong', [[0, () => js(`{ const e = document.querySelector('#wrong'); ${words} } 0`)]])
      await js("document.querySelector('#wrong').remove()")
      return new Set(judge(seen, how).map(w => w.kind))
    }
    const plays = (keys, more = '') => `e.animate(${keys}, { duration: 300 }); ${more}`
    assert.deepEqual([...await kinds(plays("[{ translate: '0px' }, { translate: '200px' }]", "e.style.translate = '200px'"))], [])
    assert((await kinds("e.style.left = '340px'")).has('jumps'))
    assert((await kinds(plays("[{ translate: '0px' }, { translate: '200px' }]"))).has('leaps'))
    assert((await kinds(plays("[{ translate: '0px' }, { translate: '60px' }, { translate: '0px' }]"))).has('goes back'))
    assert((await kinds(plays("[{ scale: '1 1' }, { scale: '2 1' }]", "e.style.scale = '2 1'"))).has('stretched'))
    assert((await kinds(plays("[{ translate: '0px' }, { translate: '200px' }]", "e.style.translate = '200px'"), { calm: true })).has('moves'))
    // One that scrolls and only comes has scrolled nothing, and one that goes on from where it came has.
    const comes = `e.className = 'scroll'; e.style.overflow = 'auto'; e.innerHTML = '<div style="height:400px"></div>';`
    assert(!(await kinds(comes)).has('scrolls'))
    assert((await kinds(comes + 'setTimeout(() => { e.scrollTop = 30 }, 150);')).has('scrolls'))
  },
  async 'the mark of the tabs glides, and is sent back on its way'() {
    await go('tabs'); const tab = n => here('[role=tab]') + `[${n}]`
    await right(['translate'], [[0, press(tab(1))]])
    await right(['translate'], [[0, press(tab(0))], [70, press(tab(1))]])
  },
  async 'a mark that gets another size as well keeps its speed when it is sent back'() {
    await go('toggle')
    // The one whose parts differ most, from its narrowest to its widest.
    await js(`{ const wide = e => e.offsetWidth, all = ${here('[role=radiogroup]')}.map(g => [...g.querySelectorAll('[role=radio]')].sort((a, b) => wide(a) - wide(b))).filter(g => g.length > 1); window.parts = all.sort((a, b) => wide(b.at(-1)) - wide(b[0]) - wide(a.at(-1)) + wide(a[0]))[0]; parts[0].click() } 0`)
    assert(await js('parts.at(-1).offsetWidth - parts[0].offsetWidth') > 8, 'they are all as wide'); await see('parts[0]'); await sleep(600)
    await right(['translate', 'width'], [[0, press('parts.at(-1)')]])
    await right(['translate', 'width'], [[0, press('parts[0]')], [60, press('parts.at(-1)')]])
  },
  async 'a section opens, what is below glides, and all of it turns round'() {
    await go('accordion'); const head = here('[aria-expanded]')
    await right(['translate', 'height'], [[0, press(head + '[1]')]])
    await right(['height'], [[0, press(head + '[2]')], [80, press(head + '[1]')]])
  },
  async 'a dialog and a sheet come, go, and are one thing when they are called back'() {
    await go('sheet')
    for (const [name, how] of [['Rename…', 'scale'], ['From the right', 'translate']]) {
      const opens = button(name); await see(opens)
      await right([how], [[0, press(opens)]])
      // What is in it fits: the part that would scroll has nowhere to go, and no bar.
      const parts = await js("[...document.querySelectorAll('#app [role=dialog] .scroll')].map(e => { e.scrollTop = 50; return [e.scrollTop, e.scrollHeight - e.clientHeight, e.offsetWidth - e.clientWidth] })")
      assert(parts.length && parts.flat().every(n => n === 0), `${name}: ${JSON.stringify(parts)}`)
      await right([how], [[0, escape], [90, () => js(opens + '.click()')]])
      await right([how], [[0, escape]])
      await right([how], [[0, press(opens)], [90, escape]])
    }
  },
  async 'what lies behind a sheet is as dark when that is called back as it was'() {
    await go('sheet'); const opens = button('From the right'); await see(opens); await tap(b, opens); await sleep(1100)
    const dark = "Math.max(0, ...[...document.querySelectorAll('#app *')].filter(e => e.offsetWidth >= innerWidth && e.offsetHeight >= innerHeight).map(e => /^rgba\\(0, 0, 0, ([\\d.]+)\\)$/.exec(getComputedStyle(e).backgroundColor)).map(m => m ? Number(m[1]) : 0))"
    let was, now
    await film(b, '#none', [[0, escape], [60, async () => { was = await js(dark); await js(opens + '.click()'); await js('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))'); now = await js(dark) }]])
    assert(was > 0.05, `it is gone already: ${was}`); assert(Math.abs(was - now) < 0.03, `it was ${was}, and is ${now}`)
    await escape(); await sleep(900)
  },
  async 'springs take the speed along that they are given'() {
    await go('animations')
    await right(['translate'], [[0, press(button('Go'))], [120, press(button('Go'))]], { bounces: true, skips: name => name.includes('To the ') })
  },
  async 'a gradient, a clip path and a mask go to another, and turn round from what is seen'() {
    await go('animations'); const paint = button('Repaint'); await see(paint)
    const beside = `[...(${paint}).parentElement.nextElementSibling.children]`
    // The clock of what plays is set by hand, in the frame in which it has begun: those held before are gone when it has turned round.
    const at = part => js(`(async () => { let all = []; const late = performance.now() + 5000
      do { await new Promise(requestAnimationFrame); all = document.getAnimations().filter(a => a instanceof CSSTransition) } while ((!all.length || all.some(a => a.held)) && performance.now() < late)
      if (!all.length || all.some(a => a.held)) throw new Error('nothing has begun to move')
      for (const a of all) { a.held = true; a.pause(); a.effect.updateTiming({ easing: 'linear' }); a.currentTime = 500 * ${part} }
      return ${beside}.map(e => { const s = getComputedStyle(e); return { image: s.backgroundImage, cut: s.clipPath, mask: s.maskImage } }) })()`)
    const colors = css => (css.match(/(rgba?|oklab|oklch|color)\([^)]*\)/g) ?? []).length
    await js(`${paint}.click()`)
    const half = await at(0.5)
    assert(half[0].image.includes('135deg'), half[0].image); assert.equal(colors(half[0].image), 3)
    assert(half[1].cut.startsWith('inset(10% 30% 10% 0%'), half[1].cut)
    assert(half[2].mask.includes(' 50%'), half[2].mask)
    await js(`${paint}.click()`)
    const back = await at(0)
    assert.deepEqual(back, half, 'it jumps when it turns round')
    await js('for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish(); 0')
    const rested = () => js(`${paint}.parentElement.innerText.match(/Came to rest \\d+ times/)[0]`)
    for (let i = 0; i < 100 && await rested() === 'Came to rest 0 times'; i++) await sleep(50)
    // The first of them says so once, however often it was turned round.
    await sleep(300); assert.equal(await rested(), 'Came to rest 1 times')
  },
  async 'what begins and ends within one slow frame has come to rest once'() {
    await go('animations'); const paint = button('Repaint'); await see(paint)
    const rested = () => js(`Number(${paint}.parentElement.innerText.match(/Came to rest (\\d+) times/)[1])`)
    const before = await rested()
    // The browser tells of the beginning only with the next frame, and by then it is over.
    await js(`(async () => { ${paint}.click(); let all = []; const late = performance.now() + 5000
      do { all = document.getAnimations().filter(a => a instanceof CSSTransition); if (!all.length) await new Promise(requestAnimationFrame) } while (!all.length && performance.now() < late)
      for (const a of all) a.finish() })()`)
    for (let i = 0; i < 100 && await rested() === before; i++) await sleep(50)
    await sleep(300); assert.equal(await rested(), before + 1)
  },
  async 'a box hears of each thing in it that is gone, and not of what came back'() {
    await go('animations'); const away = button('Take them away'); await see(away)
    const says = n => js(`document.querySelector('#app').innerText.includes('${n} are gone')`)
    await js(`${away}.click()`); await sleep(60); await js(`${button('Bring them')}.click()`); await sleep(1500)
    assert(await says(0), 'what came back is not gone')
    await js(`${away}.click()`); await sleep(1500); assert(await says(9), 'nine are gone')
  },
  async 'the cards make room for the one in the hand'() {
    await go('kanban')
    const card = "document.querySelector('#app [data-drag=rests]')", r = await box(card), [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
    const move = async (from, to) => { for (let i = 1; i <= 6; i++) await b.mouse('mouseMoved', x + 10, y + from + (to - from) * i / 6, { buttons: 1 }) }
    await b.mouse('mousePressed', x, y); await move(0, 20)
    const seen = await film(b, '#app', [[0, () => move(20, 110)]])
    assert(seen.played.translate, 'nothing makes room')
    // What is in the hand goes with that, and not by itself.
    assert.deepEqual(judge(seen).filter(w => w.kind !== 'jumps'), [])
    await escape(); await b.mouse('mouseReleased', x + 10, y + 110)
  },
  async 'who wants less motion sees where all is at once'() {
    await b.tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    const calm = async acts => { const wrong = judge(await film(b, '#app', acts), { calm: true }); assert.equal(wrong.length, 0, told(wrong).join('\n')) }
    await go('tabs'); await calm([[0, press(here('[role=tab]') + '[1]')]])
    await go('toggle'); await calm([[0, press(here('[role=radio]') + '[2]')]])
    await go('accordion'); await calm([[0, press(here('[aria-expanded]') + '[1]')]])
    await go('sheet'); await see(button('From the right')); await calm([[0, press(button('From the right'))], [300, escape]])
    await b.tell('Emulation.setEmulatedMedia', { features: [] })
  },
  async 'what glides is played beside the page'() {
    await go('tabs')
    const all = []; let over; const end = new Promise(done => { over = done })
    b.hear('Tracing.dataCollected', p => all.push(...p.value)); b.hear('Tracing.tracingComplete', () => over())
    await b.tell('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['blink.animations', 'devtools.timeline'] } })
    await tap(b, here('[role=tab]') + '[1]'); await sleep(700)
    await b.tell('Tracing.end'); await end; b.hear('Tracing.dataCollected', null); b.hear('Tracing.tracingComplete', null)
    // Ours have no name; those of the style sheet are called after their property.
    const ours = all.filter(e => e.name === 'Animation' && e.args?.data?.compositeFailed !== undefined && !e.args.data.unsupportedProperties?.length).map(e => e.args.data.compositeFailed)
    assert(ours.includes(0), `the browser plays it itself, or says why not: ${ours}`)
    assert(!ours.some(why => why & (16 | 64)), `one is added to another: ${ours}`)
  },
}
await run(b, tests, folder)
