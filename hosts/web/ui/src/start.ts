// An app from its files: the guest, our own code beside it, and the thread of its work.
import { again } from './again.ts'
import { answers } from './answers.ts'
import { Assets } from './assets.ts'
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
  const [module, kit, assets] = await Promise.all([compiled(urls[0]), compiled(urls[1]), waited('assets.json', Assets.from(files))])
  // The address in the app, as `History` reckons it.
  const to = new URL(entries.href), goal = '/' + (to.pathname.startsWith(base) ? to.pathname.slice(base.length) : '') + to.search
  const rest = Rest.of(module, urls[0].href, goal), restOfKit = Rest.of(kit, urls[1].href, goal)
  await waited('the parts of the page', Promise.all([rest?.page(), restOfKit?.page()]))
  for (const r of [rest, restOfKit]) if (r && !r.loading) r.loads(new Thread(work))
  const ground = await waited('the rest of the page', Promise.resolve(where()))
  await waited('the answers beside the page', filed(ground.late))
  // After the page is read: a server may have said them.
  fonts(assets.fonts)
  const turn: Turn = { waits: false, ring() {}, ends: ground.ends }
  const [guest, dresser] = await waited('the guests', Promise.all([Guest.start(module, rest, answers(turn, assets)), Guest.start(kit, restOfKit, [])])), style = new Style(dresser, ground)
  ground.ends.throwIfAborted()
  const worker = new Thread<Told>(work)
  ground.ends.addEventListener('abort', () => worker.end())
  worker.tell({ module, url: urls[0].href, goal, reads: prefers() })
  // What somebody wrote beforehand is seen already, and may be scrolled and read while the app comes to know it elsewhere. Where nothing is seen, nothing is faster than to begin here.
  let scouts: Scouts | null = null
  if (ground.root.firstElementChild) {
    rest?.parts.forEach((part, i) => { if (part.module) worker.tell({ part: i, of: part.module }) })
    scouts = new Scouts(worker, kit, urls[1].href)
    restOfKit?.parts.forEach((part, i) => { if (part.module) worker.tell({ part: i, of: part.module, kit: true }) })
  }
  const page = new Page(guest, ground, style, worker, entries, base, turn, assets, languages, scouts, scouts && { app: new Scout(scouts, 'app', guest), kit: new Scout(scouts, 'kit', dresser) })
  if (scouts) await waited('the first page', page.begun, ground.ends)
  // The first page stands by now.
  void restOfKit?.all().then(() => rest?.all())
  if (!restOfKit) void rest?.all()
  return { page, style }
}
