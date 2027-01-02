// An app from its files: the guest, our own code beside it, and the thread of its work.
import { again } from './again.ts'
import { answers } from './answers.ts'
import { Assets } from './assets.ts'
import { Beforehand } from './beforehand.ts'
import { Dresser } from './dresser.ts'
import { fonts } from './fonts.ts'
import type { Turn } from './given.ts'
import type { Ground } from './ground.ts'
import { Guest } from './guest.ts'
import type { Entries } from './history.ts'
import { at, type Marks } from './marks.ts'
import { Page, type Told } from './page.ts'
import { Rest } from './rest.ts'
import { Scout, Scouts } from './scout.ts'
import { compiled as made, waited } from './stalls.ts'
import { Style } from './style.ts'
import { filed } from './late.ts'
import { type Languages, NONE, prefers } from './languages.ts'
import { Thread } from './thread.ts'

const known = new Map<string, Promise<WebAssembly.Module>>()
/** A page that a server wrote is seen by now, and does nothing without these: one failure on the way is not the end of it. */
function fetched(url: URL): Promise<WebAssembly.Module> {
  return again(async () => {
    const got = await fetch(url)
    if (!got.ok) throw new Error(`${url.pathname.replace(/.*\//, '')}: ${got.status}`)
    return made(got)
  }).catch(e => { throw new Error(`it could not be loaded: ${e instanceof Error ? e.message : String(e)}`) })
}
/** Several of the same app on one page load it once. */
function compiled(url: URL): Promise<WebAssembly.Module> {
  const had = known.get(url.href) ?? fetched(url)
  known.set(url.href, had)
  had.catch(() => known.delete(url.href))
  return had
}
/** `where` is asked once everything is loaded. `files` is the folder it lies in, `base` where the addresses of its pages begin. */
export async function start(where: () => Ground | Promise<Ground>, files: URL, app: string, entries: Entries, base: string, marks: Marks, languages: Languages = NONE): Promise<{ page: Page, style: Style }> {
  const urls = [at(app, files, marks), at('web_kit.wasm', files, marks)] as const, work = at('work.js', files, marks)
  // A page that names it needs it to begin, and it is compiled beside the app. Whether it comes is heard below.
  const named = [...document.querySelectorAll<HTMLLinkElement>('link[rel=preload]')].some(l => l.href === urls[1].href) ? compiled(urls[1]) : null
  named?.catch(() => {})
  const [module, assets] = await Promise.all([compiled(urls[0]), waited('assets.json', Assets.from(files))])
  // The address in the app, as `History` reckons it.
  const to = new URL(entries.href), goal = '/' + (to.pathname.startsWith(base) ? to.pathname.slice(base.length) : '') + to.search
  const rest = Rest.of(module, urls[0].href, goal)
  if (rest) await waited('the part of the page', rest.page())
  // With what `web_kit` said beforehand the page begins without it, and it comes after that. Otherwise it is on its way already: whoever wrote the page named it.
  const before = Beforehand.of(module, rest?.parts.flatMap(p => p.module ?? []) ?? [], marks), kit = before ? null : await (named ?? compiled(urls[1]))
  const restOfKit = kit && Rest.of(kit, urls[1].href, goal)
  if (restOfKit) await waited('the part of web_kit', restOfKit.page())
  for (const r of [rest, restOfKit]) if (r && !r.loading) r.loads(new Thread(work))
  const ground = await waited('the rest of the page', Promise.resolve(where()))
  await waited('the answers beside the page', filed(ground.late))
  // After the page is read: a server may have said them.
  fonts(assets.fonts)
  const turn: Turn = { waits: false, ring() {}, ends: ground.ends }
  const [guest, own] = await waited('the guests', Promise.all([Guest.start(module, rest, answers(turn, assets)), kit && Guest.start(kit, restOfKit, [])]))
  ground.ends.throwIfAborted()
  const worker = new Thread<Told>(work)
  ground.ends.addEventListener('abort', () => worker.end())
  worker.tell({ module, url: urls[0].href, goal, reads: prefers() })
  // What somebody wrote beforehand is seen already, and may be scrolled and read while the app comes to know it elsewhere. Where nothing is seen, nothing is faster than to begin here.
  const written = ground.root.firstElementChild !== null, scouts = written || before ? new Scouts(worker, written) : null
  const dresser = before && new Dresser(urls[1], goal, work, scouts!), style = new Style(own, ground, before, dresser)
  if (written) {
    rest?.parts.forEach((part, i) => { if (part.module) worker.tell({ part: i, of: part.module }) })
    if (kit) scouts!.kit(kit, urls[1].href)
    restOfKit?.parts.forEach((part, i) => { if (part.module) scouts!.part(i, part.module) })
  }
  const page = new Page(guest, ground, style, worker, entries, base, turn, assets, languages, scouts, written ? { app: new Scout(scouts!, 'app', guest), kit: dresser ?? new Scout(scouts!, 'kit', own!) } : null)
  if (written) await waited('the first page', page.begun, ground.ends)
  // The first page stands by now.
  if (dresser) void page.drawn.then(async () => {
    void style.land('low')
    // Without a connection the app waits for none of it.
    await Promise.race([style.land('low'), dresser.missed])
    void dresser.rest?.all()
    await rest?.all()
  })
  else void (restOfKit?.all() ?? Promise.resolve()).then(() => rest?.all())
  return { page, style }
}
