// Messages that the system shows for the app: those of the browser, which asks the user before the first one. Buttons there are only for pages with a worker of their own that stays, so there are none here.
import type { Turn } from './given.ts'
import type { NoticesNews, NoticesNotices, TroubleTrouble } from './wire.gen.ts'

const NEWS = 'notices.news'

export function notices(turn: Turn): NoticesNotices {
  let all: NoticesNews[] = []
  // Null while the user is asked.
  const there = new Map<string, Notification | null>()
  /** Which `post` a name belongs to. */
  const asked = new Map<string, object>()
  const tell = (n: NoticesNews) => { all.push(n); turn.ring(NEWS) }
  const not = (id: string, kind: TroubleTrouble['kind'], why: string) => { there.delete(id); tell({ is: 'Not', 0: id, 1: { kind, why } }) }
  const remove = (id: string) => { const n = there.get(id); there.delete(id); n?.close(); all = all.filter(x => x[0] !== id) }
  turn.ends.addEventListener('abort', () => { for (const id of [...there.keys()]) remove(id) })
  // The turn that asks for it is still going on: what it hears comes after that.
  const later = () => new Promise<void>(done => setTimeout(done))
  return {
    post(n) {
      const old = there.get(n.id), mine = {}
      asked.set(n.id, mine)
      there.set(n.id, old ?? null)
      void (async () => {
        await later()
        const own = () => asked.get(n.id) === mine && there.has(n.id)
        if (typeof Notification === 'undefined') { if (own()) not(n.id, 'Missing', 'This browser shows no messages for a page'); return }
        const may = Notification.permission === 'default' ? await Notification.requestPermission().catch(() => 'default' as const) : Notification.permission
        // Taken back meanwhile, or another one has its place.
        if (!own()) return
        if (may === 'default') { not(n.id, 'NotNow', 'The user has not said yet whether this page may show messages'); return }
        if (may === 'denied') { not(n.id, 'Refused', 'The user does not want messages of this page'); return }
        let it: Notification
        // With the same tag it takes the place of the last one, and is heard again.
        try { it = new Notification(n.title, { body: n.body, silent: !n.sound, tag: n.id, renotify: true } as NotificationOptions) } catch (e) { not(n.id, 'Missing', e instanceof Error ? e.message : String(e)); return }
        there.set(n.id, it)
        const is = () => there.get(n.id) === it
        it.addEventListener('show', () => { if (is()) tell({ is: 'Shown', 0: n.id }) })
        it.addEventListener('click', () => { if (!is()) return; window.focus(); there.delete(n.id); it.close(); tell({ is: 'Opened', 0: n.id }) })
        it.addEventListener('close', () => { if (is()) { there.delete(n.id); tell({ is: 'Dismissed', 0: n.id }) } })
        it.addEventListener('error', () => { if (is()) not(n.id, 'Failed', 'The browser could not show it') })
      })()
    },
    news() { const now = all; all = []; return now },
    remove,
    remove_all() { for (const id of [...there.keys()]) remove(id); all = [] },
    // A page that is closed shows nothing, and the browser plans nothing for it.
    plan(n) { void later().then(() => not(n.id, 'Missing', 'A browser cannot plan messages')) },
    planned: () => [],
  }
}
/** Only the page has them. */
export const noticesElsewhere = (): NoticesNotices => { const no = (): never => { throw new Error('messages are for the page and not for work') }; return { post: no, news: no, remove: no, remove_all: no, plan: no, planned: no } }
