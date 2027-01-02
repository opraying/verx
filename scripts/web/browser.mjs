// A Chrome without a window and with a profile of its own, for the tests of scripts/web.py. Only what Chrome's own protocol has; nothing is installed.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { loadavg } from 'node:os'
import { resolve } from 'node:path'

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const sleep = ms => new Promise(done => setTimeout(done, ms))

// No browser stays behind: they are closed when a test ends in whatever way, and when it is told to end. If it is killed, the next one closes what it left.
const ends = new Set()
/** What the test starts besides ends with it as well. `end` may not wait for anything. */
export const alsoEnds = end => { ends.add(end); return () => ends.delete(end) }
process.on('exit', () => { for (const end of ends) try { end() } catch {} })
for (const [name, n] of [['SIGHUP', 1], ['SIGINT', 2], ['SIGTERM', 15]]) process.on(name, () => process.exit(128 + n))
/** scripts/turn.py ends what takes 30 minutes, and gives it no time for this. */
const MOST = 25 * 60_000
setTimeout(() => { console.log(`BAD  not done after ${MOST / 60_000} minutes`); process.exit(1) }, MOST).unref()

/** What runs under that number, or nothing. */
const command = pid => { try { return execFileSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return '' } }
/** The browser and all it started, which are a group. */
const endGroup = pid => { try { process.kill(-pid, 'SIGKILL') } catch {} }
function closeLeft(notes) {
  for (const name of readdirSync(notes)) {
    const note = notes + '/' + name
    let said
    // Another test may be writing it, or have ended meanwhile.
    try { said = JSON.parse(readFileSync(note, 'utf8')) } catch { continue }
    const { node, chrome, profile } = said
    if (/\bnode\b/.test(command(node))) continue
    // The number may be that of something else by now: only a browser with this very folder is ours.
    if (command(chrome).includes('--user-data-dir=' + profile + ' ')) endGroup(chrome)
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    rmSync(note, { force: true })
  }
}

/** `WITHOUT=new`: as the oldest browsers that there is an app for (hosts/web/README.md). Wasm cannot stand still for an answer, work can only write into files themselves, nothing is placed by another thing or moved by what is scrolled:
 *  this one can still do that, but `moors.ts` takes it that it cannot, and says so to it. */
const DROPS = 'delete self.ViewTimeline; delete WebAssembly.Suspending; delete WebAssembly.promising; if (!self.document) delete FileSystemFileHandle.prototype.createWritable'
const PLACES = "{ const can = CSS.supports.bind(CSS); CSS.supports = (...a) => !String(a[0]).includes('position-area') && can(...a) }"
const WITHOUT = process.env.WITHOUT !== 'new' ? null : `${DROPS}; ${PLACES}; { const Was = self.Worker, first = URL.createObjectURL(new Blob([${JSON.stringify(DROPS)}], { type: 'text/javascript' }))
  self.Worker = function (url, how) { return new Was(URL.createObjectURL(new Blob(['import ' + JSON.stringify(first) + '; import ' + JSON.stringify(new URL(url, location.href).href)], { type: 'text/javascript' })), { ...how, type: 'module' }) } }`

const PATIENCE = 60_000
/** What a test ends with if Chrome itself fell over, for `scripts/web.py`. */
const CHROME_FELL = 3
/** How far a page is: what the app waits for, and whether the script for its work came. */
const LOOKS = `[location.pathname, document.readyState, document.visibilityState, window.ui_web ? 'the app is there' : 'it waits for ' + ([...window.ui_waits ?? ['its script, which never ran']].join(' and ') || 'nothing'), 'work.js ' + (performance.getEntriesByType('resource').some(e => /work\\.js/.test(e.name)) ? 'came' : 'did not come')].join(', ')`
/** `glides`: it scrolls smoothly where a page asks for that, also on a Mac whose settings say that nothing does. */
export async function open(url, scratch, { width = 1200, height = 800, touch = false, glides = false, profile: own } = {}) {
  const notes = resolve(scratch, 'browsers')
  mkdirSync(notes, { recursive: true })
  closeLeft(notes)
  // One of the test's own stays, to be opened again.
  const profile = resolve(own ?? mkdtempSync(scratch + '/profile-'))
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--hide-scrollbars', '--mute-audio', ...(glides ? ['--enable-smooth-scrolling'] : []), `--window-size=${width},${height}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true })
  const note = `${notes}/${chrome.pid}.json`, clean = () => { if (!own) rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); rmSync(note, { force: true }) }
  const stays = alsoEnds(() => { endGroup(chrome.pid); clean() })
  const waiting = new Map(), gone = new Promise(done => { chrome.on('exit', done); chrome.on('error', done) })
  if (chrome.pid) writeFileSync(note, JSON.stringify({ node: process.pid, chrome: chrome.pid, profile }))
  // Nobody waits for an answer that cannot come.
  gone.then(() => { for (const { badly } of waiting.values()) badly(new Error('the browser is gone')); waiting.clear() })
  const close = async () => {
    // Asked first: a profile that is opened again has to be written to the end.
    chrome.kill()
    await Promise.race([gone, sleep(10_000)])
    if (chrome.pid) endGroup(chrome.pid)
    await gone
    stays(); clean()
  }
  try {
    const address = await new Promise((found, not) => {
      let said = ''
      chrome.stderr.on('data', d => { said += d; const m = /ws:\/\/\S+/.exec(said); if (m) found(m[0]) })
      setTimeout(() => not(new Error('Chrome does not start: ' + said)), 20000).unref()
    })
    // `at`: which page each session is of. `died`: what those ended of whose process is gone.
    const line = new WebSocket(address), logs = [], hears = new Map(), at = new Map(), died = new Map()
    await new Promise((done, not) => { line.onopen = done; line.onerror = () => not(new Error('Chrome does not answer')) })
    let last = 0
    line.onmessage = m => {
      const d = JSON.parse(m.data)
      if (d.id) { if (!waiting.has(d.id)) return; const { well, badly } = waiting.get(d.id); waiting.delete(d.id); d.error ? badly(new Error(d.error.message)) : well(d.result) }
      else if (hears.has(d.method)) hears.get(d.method)(d.params)
      else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) logs.push(d.params.args.map(a => a.value ?? a.description).join(' '))
      else if (d.method === 'Runtime.exceptionThrown') logs.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text)
      // Nobody answers for it any more, and what was asked would only wait. `errorCode` is the signal or what Chrome ended it with.
      else if (d.method === 'Target.targetCrashed') {
        const { targetId, status, errorCode } = d.params, why = `the process of the page is gone: ${status} ${errorCode}`
        logs.push(why); died.set(targetId, why)
        for (const [id, w] of waiting) if (at.get(w.sessionId) === targetId) { waiting.delete(id); w.badly(Object.assign(new Error(why), { hangs: true })) }
      }
      else if (d.method === 'Log.entryAdded' && ['error', 'warning'].includes(d.params.entry.level)) logs.push(d.params.entry.text + (d.params.entry.url ? ` ${d.params.entry.url}` : ''))
    }
    /** What there is to see when a page does not answer: whether the browser does, and its other pages, and who works. Nobody waits for any of it for long. */
    const scene = async silent => {
      const soon = (sessionId, method, params) => Promise.race([ask(sessionId, method, params).catch(e => ({ why: e.message })), sleep(3000).then(() => null)])
      const targets = await soon(undefined, 'Target.getTargets', { filter: [{}] }), out = [`the browser ${targets?.targetInfos ? 'answers' : 'does not answer either'}, the load of the machine is ${loadavg()[0].toFixed(0)}`]
      const threads = targets?.targetInfos?.filter(t => t.type === 'worker').length
      if (threads !== undefined) out.push(`${threads} threads of pages`)
      out.push(...await Promise.all([...at.keys()].map(async id => { const r = await soon(id, 'Runtime.evaluate', { expression: LOOKS, returnByValue: true }); return `${id === silent ? 'that page' : 'another page'}: ${r?.result?.value ?? r?.why ?? 'no answer'}` })))
      const all = execFileSync('ps', ['-axww', '-o', 'pgid=,pid=,stat=,%cpu=,time=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').map(l => l.trim().split(/\s+/)).filter(l => l[0] === String(chrome.pid))
      for (const [, pid, stat, cpu, time, ...words] of all) out.push(`${/--type=(\S+)/.exec(words.join(' '))?.[1] ?? 'browser'} ${pid}: ${stat}, ${cpu} % of a processor, ${time} in all`)
      return out.join('\n')
    }
    const ask = (sessionId, method, params = {}) => new Promise((well, badly) => { if (chrome.exitCode !== null || chrome.signalCode !== null) return badly(new Error('the browser is gone')); const id = ++last, why = died.get(at.get(sessionId))
      if (why) return badly(Object.assign(new Error(why), { hangs: true }))
      // One that hangs would hold up all that waits for its turn on this machine.
      const late = setTimeout(async () => { if (waiting.delete(id)) badly(Object.assign(new Error(`no answer to ${method} in ${PATIENCE / 1000} s: ${JSON.stringify(params).slice(0, 300)}\n${await scene(sessionId).catch(e => 'nothing is known of it: ' + e.message)}`), { hangs: true })) }, PATIENCE), ends = f => x => { clearTimeout(late); f(x) }
      waiting.set(id, { well: ends(well), badly: ends(badly), sessionId }); line.send(JSON.stringify({ id, method, params, sessionId })) })
    /** Another page in the same browser, which has the same files. `logs` are those of all of them. It hides the one before, and Chrome gives a hidden page the lowest priority there is: on a machine that is busy
     *  it may not answer for minutes. `beside`: in a window of its own, and both are seen. */
    const tab = async (url, { beside = false } = {}) => {
      const { targetId } = await ask(undefined, 'Target.createTarget', { url: 'about:blank', newWindow: beside })
      const { sessionId } = await ask(undefined, 'Target.attachToTarget', { targetId, flatten: true }), tell = (method, params) => ask(sessionId, method, params)
      at.set(sessionId, targetId)
      for (const part of ['Page', 'Runtime', 'Log', 'Inspector']) await tell(part + '.enable')
      await tell('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: touch })
      if (touch) await tell('Emulation.setTouchEmulationEnabled', { enabled: true })
      if (WITHOUT) await tell('Page.addScriptToEvaluateOnNewDocument', { source: WITHOUT })
      const js = async words => {
        const r = await tell('Runtime.evaluate', { expression: words, returnByValue: true, awaitPromise: true }).catch(e => {
          // The browser says so of a promise that nobody can keep any more: whoever was asked is gone, as a thread that has ended. To hold on to it would only be to wait for ever.
          throw e.message === 'Promise was collected' ? Object.assign(new Error(`whoever was to answer is gone: ${words.slice(0, 200)}`), { gone: true }) : e
        })
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
        return r.result.value
      }
      const until = async (words, what = words) => {
        let why = ''
        // While one page makes way for another there is nobody to ask.
        for (let i = 0; i < 200; i++) { try { if (await js(`(async () => !!await (${words}))()`)) return; why = '' } catch (e) { if (e.hangs) throw e; why = e.message }; await sleep(50) }
        // Whether the app began at all, and what it waits for if it did not get on: hosts/web/ui/src/stalls.ts.
        const waits = await js(`window.ui_web || !window.ui_waits && !document.querySelector('script[data-app]') ? '' : 'the app has not begun: ' + ${LOOKS}`).catch(() => '')
        throw new Error(`never: ${what} ${why}\n${[waits, ...logs].filter(Boolean).join('\n')}`)
      }
      const shot = async file => writeFileSync(file, Buffer.from((await tell('Page.captureScreenshot')).data, 'base64'))
      const mouse = (type, x, y, more = {}) => tell('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...more })
      /** Until it stands still, as whoever presses it waits for that: if it goes away under the pointer between down and up, no browser takes that for a click. What always moves is not waited for. */
      const still = words => js(`(async () => { const at = () => { const r = (${words})?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height].join() }, ends = performance.now() + 3000
        for (let was = at(); performance.now() < ends;) { await new Promise(done => { requestAnimationFrame(done); setTimeout(done, 200) }); const now = at(), e = ${words}
          if (now === was && !document.getAnimations().some(a => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity && a.effect?.target?.contains(e))) return; was = now } })()`)
      /** Presses the middle of what `words` finds, if that is what is there. */
      const press = async words => {
        await still(words)
        const at = await js(`(() => { const e = ${words}; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, hit = document.elementFromPoint(x, y); return { x, y, by: e.contains(hit) ? '' : hit?.outerHTML.slice(0, 160) ?? 'nothing' } })()`)
        if (!at) throw new Error('not there: ' + words)
        if (at.by) throw new Error(`covered: ${words} by ${at.by}`)
        await mouse('mousePressed', at.x, at.y)
        await mouse('mouseReleased', at.x, at.y)
      }
      /** Loads the page once more, and is done when that one has begun. One that is still on its way cannot be loaded again. */
      const reload = async () => {
        await until("location.href !== 'about:blank' && document.readyState === 'complete'", 'a page to load again')
        await js('window.before_reload = true')
        await tell('Page.reload')
        await until('!window.before_reload', 'the page once more')
      }
      await tell('Page.navigate', { url })
      /** `f` gets what the browser says by itself with that name, until it is told null. */
      const hear = (method, f) => { if (f) hears.set(method, f); else hears.delete(method) }
      return { js, until, shot, press, reload, mouse, tell, hear, logs, close, tab, died, leave: () => ask(undefined, 'Target.closeTarget', { targetId }) }
    }
    await ask(undefined, 'Target.setDiscoverTargets', { discover: true })
    return await tab(url)
  } catch (e) { await close(); throw e }
}

export const near = (a, b) => assert(Math.abs(a - b) < 1.5, `${a} is not ${b}`)

/** What the tests of all apps need besides. */
export function helpers(b) {
  const { js } = b
  const button = name => `[...document.querySelectorAll('#app button')].find(e => (e.getAttribute('aria-label') ?? e.textContent).trim() === ${JSON.stringify(name)})`
  const key = async (key, vk, text) => { for (const type of [text ? 'keyDown' : 'rawKeyDown', 'keyUp']) await b.tell('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: vk, text: type === 'keyUp' ? undefined : text }) }
  const box = what => js(`(({ x, y, width, height, bottom }) => ({ x, y, width, height, bottom }))((${what}).getBoundingClientRect())`)
  /** What `words` says in every frame, from before `act` until all is still. */
  const during = async (words, act) => {
    await js(`(() => { const s = window.seen = [], f = () => { if (window.seen !== s) return; s.push(${words}); requestAnimationFrame(f) }; f() })()`)
    await act()
    await sleep(1300)
    return js('(s => { window.seen = null; return s })(seen)')
  }
  return { button, key, box, during }
}

/** Runs them one after the other, on one page, and ends with 1 if one is bad or the console said something. `nowhere`: paths that are asked for though nothing is there, where a real host says 404. `known`: whether a line of the console is one that has to be there. */
export async function run(b, tests, folder, nowhere = [], known = () => false) {
  let bad = 0
  try {
    await b.until('window.ui_web?.page.tree', 'the first page')
    for (const [name, test] of Object.entries(tests)) {
      try { await test(); console.log('ok   ' + name) } catch (e) { bad++; console.log(`BAD  ${name}\n     ${e.message}`); // One that another page lies over may not be drawn at all.
        await b.shot(`${folder}/bad-${bad}.png`).catch(e => console.log(`     no picture: ${e.message}`)) }
    }
    const meant = l => { const url = / 404 \(.*\) (\S+)$/.exec(l)?.[1]; return url !== undefined && nowhere.includes(new URL(url).pathname) }
    const said = new Set(b.logs.filter(l => !meant(l) && !known(l)))
    if (said.size) { bad++; console.log('BAD  the console\n     ' + [...said].slice(0, 5).join('\n     ')) }
  } finally { await b.close() }
  // Chrome 148 reads a null pointer when a page goes while a thread of it is in `FileSystemSyncAccessHandle.write`, also with a page of three lines and nothing of ours. Only as an older browser do we
  // write that way in it. `scripts/web.py` then runs all of them once more.
  process.exit(!bad ? 0 : WITHOUT && [...b.died.values()].some(why => why.endsWith('crashed 11')) ? CHROME_FELL : 1)
}
