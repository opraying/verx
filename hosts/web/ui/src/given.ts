// What the user gives the app and gets from it: the clipboard, and files. The panels are those of the browser.
//
// A page never learns where a file is. An address is `blob:…#/name.txt`: a request reads it as well, in the page and in work, and it is good for as long as the page is there.
// That of a folder leads to a list of what is in it.
import { Failed } from './bytes.ts'
import type { ClipboardClip, ClipboardClipboard, ClipboardKind, FilePanelAnswer, FilePanelFile, FilePanelFilePanels, FilePanelFiles, FilePanelItem, TroubleTrouble } from './wire.gen.ts'

/** What the services of a page have to know of the turn that asks them. */
export interface Turn {
  /** The user did something just now, and the app may stand still for an answer. */
  waits: boolean
  /** For what comes later. */
  ring(bell: string): void
  /** The app is gone. */
  ends: AbortSignal
}

const FOLDER = 'application/x-blood-folder', ANSWERED = 'file_panel.answered'
const trouble = (kind: TroubleTrouble['kind'], why: string) => new Failed<TroubleTrouble>({ kind, why })
/** The user did something just now. */
export const active = () => navigator.userActivation?.isActive ?? true

/** The address of a file that the user gave. */
export function lent(f: Blob, name: string): string { const at = URL.createObjectURL(f); if (!f.size) empty.add(at); return `${at}#/${name}` }
/** They have no first byte, so asking for one is a mistake to the browser. */
const empty = new Set<string>()

// -- The clipboard ------------------------------------------------------------------------

const TYPES = { text: 'text/plain', html: 'text/html', picture: 'image/png' } as const
/** Browsers take nothing but PNG. */
async function png(bytes: Uint8Array): Promise<Blob> {
  const from = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: TYPES.picture })
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return from
  const map = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>])), on = new OffscreenCanvas(map.width, map.height)
  on.getContext('2d')!.drawImage(map, 0, 0)
  return on.convertToBlob({ type: TYPES.picture })
}

/** A browser tells nobody what there is before the user agreed to have it read, which it may ask them about. So `kinds` names all that there could be, until something was read. */
export function clipboard(turn: Turn): ClipboardClipboard {
  let count = 0n, known: ClipboardKind[] | null = null
  const changed = () => { count++; known = null }
  // What other apps copy is only heard of by the newest browsers. Somebody who comes back may have done so.
  navigator.clipboard?.addEventListener?.('clipboardchange', changed, { signal: turn.ends })
  for (const name of ['copy', 'cut']) document.addEventListener(name, changed, { signal: turn.ends })
  addEventListener('focus', changed, { signal: turn.ends })
  const kindsOf = (c: ClipboardClip): ClipboardKind[] => [...c.text !== null ? ['Text' as const] : [], ...c.html !== null ? ['Html' as const] : [], ...c.picture ? ['Picture' as const] : []]
  const none = (): ClipboardClip => ({ text: null, html: null, picture: null, files: [] })
  return {
    kinds: () => !navigator.clipboard?.read ? [] : known ?? ['Text', 'Html', 'Picture'],
    read() {
      if (!navigator.clipboard?.read) return none()
      if (!turn.waits) { console.warn('the clipboard can only be read when the user presses something, chooses from a menu or types a shortcut'); return none() }
      return (async () => {
        const clip = none()
        try {
          for (const item of await navigator.clipboard.read()) {
            if (clip.text === null && item.types.includes(TYPES.text)) clip.text = await (await item.getType(TYPES.text)).text() || null
            if (clip.html === null && item.types.includes(TYPES.html)) clip.html = await (await item.getType(TYPES.html)).text() || null
            if (clip.picture === null && item.types.includes(TYPES.picture)) clip.picture = new Uint8Array(await (await item.getType(TYPES.picture)).arrayBuffer())
          }
          known = kindsOf(clip)
        } catch (e) { console.info(`the clipboard was not read: ${e instanceof Error ? e.message : String(e)}`) }
        return clip
      })()
    },
    write(c) {
      const all: Record<string, Blob | Promise<Blob>> = {}
      if (c.text) all[TYPES.text] = new Blob([c.text], { type: TYPES.text })
      if (c.html) all[TYPES.html] = new Blob([c.html], { type: TYPES.html })
      if (c.picture?.length) all[TYPES.picture] = png(c.picture)
      // Files stay with the page.
      if (!Object.keys(all).length || !navigator.clipboard?.write) return false
      const may = active(), done = navigator.clipboard.write([new ClipboardItem(all)]).then(() => { changed(); known = kindsOf(c); return true }, () => false)
      return turn.waits ? done : (void done, may)
    },
    turn: () => count,
  }
}

// -- Panels for files ---------------------------------------------------------------------

interface Folder { files: File[], folders: Map<string, Folder> }
/** One that was let go on the page. What cannot be read is left out. */
export async function droppedFolder(from: FileSystemDirectoryEntry): Promise<FilePanelFile> {
  const read = async (d: FileSystemDirectoryEntry): Promise<Folder> => {
    const out: Folder = { files: [], folders: new Map() }, reader = d.createReader()
    // It gives a hundred at a time.
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>(done => reader.readEntries(done, () => done([])))
      if (!some.length) return out
      for (const e of some) {
        if (e.isDirectory) out.folders.set(e.name, await read(e as FileSystemDirectoryEntry))
        else { const f = await new Promise<File | null>(done => (e as FileSystemFileEntry).file(done, () => done(null))); if (f) out.files.push(f) }
      }
    }
  }
  return folder(from.name, await read(from))
}
/** What is in a folder, from the paths in it that a browser tells. */
function folderOf(files: File[]): FilePanelFile {
  const top: Folder = { files: [], folders: new Map() }
  for (const f of files) {
    let at = top
    for (const part of f.webkitRelativePath.split('/').slice(0, -1)) { let next = at.folders.get(part); if (!next) at.folders.set(part, next = { files: [], folders: new Map() }); at = next }
    at.files.push(f)
  }
  const [name, all] = [...top.folders][0]!
  return folder(name, all)
}
function folder(name: string, f: Folder): FilePanelFile {
  const items = [...[...f.folders].map(([n, x]) => ({ file: folder(n, x), folder: true, bytes: 0 })), ...f.files.map(x => ({ file: { name: x.name, address: lent(x, x.name) }, folder: false, bytes: x.size }))]
  // By name, as `file_panel.in_order`: capitals make no difference.
  const key = (i: { file: FilePanelFile }) => i.file.name.toLowerCase()
  items.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
  return { name, address: lent(new Blob([JSON.stringify(items)], { type: FOLDER }), name + '/') }
}

export function panels(turn: Turn): FilePanelFilePanels {
  let last = 0n, now: { number: bigint, answer: FilePanelAnswer } | null = null
  const cancelled: FilePanelAnswer = { is: 'Not', 0: { kind: 'Cancelled', why: 'It was left without an answer' } }
  const open = () => { now = { number: ++last, answer: { is: 'Waiting' } }; const mine = now; return { number: mine.number, came(a: FilePanelAnswer) { if (now === mine && mine.answer.is === 'Waiting') { mine.answer = a; turn.ring(ANSWERED) } } } }
  const pressed = () => { if (!active()) throw trouble('NotNow', 'A browser opens a panel only when the user presses something') }
  return {
    choose(w) {
      pressed()
      const p = open(), e = document.createElement('input')
      e.type = 'file'
      e.multiple = w.many
      e.webkitdirectory = w.folder
      if (!w.folder) e.accept = w.endings.map(x => '.' + x).join()
      // An empty folder gives nothing at all, and nobody can tell it from none.
      e.addEventListener('change', () => { const all = [...e.files!]; p.came(!all.length ? cancelled : { is: 'Files', 0: w.folder ? [folderOf(all)] : all.map(f => ({ name: f.name, address: lent(f, f.name) })) }) })
      e.addEventListener('cancel', () => p.came(cancelled))
      e.click()
      return p.number
    },
    save(name, bytes) {
      pressed()
      const p = open(), all = new Blob([bytes as Uint8Array<ArrayBuffer>]), saved = (as: string) => p.came({ is: 'Saved', 0: { name: as, address: lent(all, as) } })
      // Into the folder for downloads, where the browser asks if it is set to: whether it was written nobody says.
      const down = () => { const a = document.createElement('a'), url = URL.createObjectURL(all); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000); saved(name) }
      const ask = (window as unknown as { showSaveFilePicker?(o: { suggestedName: string }): Promise<FileSystemFileHandle> }).showSaveFilePicker
      if (!ask) { queueMicrotask(down); return p.number }
      void (async () => {
        let to: FileSystemFileHandle
        try { to = await ask.call(window, { suggestedName: name }) } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') p.came(cancelled)
          // Not in a page of another site.
          else down()
          return
        }
        try { const w = await to.createWritable(); await w.write(all); await w.close(); saved(to.name) } catch (e) { p.came({ is: 'Not', 0: { kind: e instanceof DOMException && e.name === 'NotAllowedError' ? 'Refused' : 'Failed', why: e instanceof Error ? e.message : String(e) } }) }
      })()
      return p.number
    },
    place() { throw trouble('Missing', 'This system has no paths to write to') },
    has_paths: () => false,
    answer: number => now?.number === number ? now.answer : { is: 'Over' },
    // Nobody can close a panel of the browser. What is chosen in it then is for nobody.
    end(number) { if (now?.number === number) now = null },
  }
}

// -- What is in them ----------------------------------------------------------------------

const unreadable = (file: FilePanelFile, kind: TroubleTrouble['kind'], why: string) => new Failed({ file, trouble: { kind, why } })
const GONE = 'It is not there any more, or it was changed since it was chosen'
/** Only what the user gave to this page. */
function given(f: FilePanelFile): string {
  if (!f.address.startsWith(`blob:${new URL(import.meta.url).origin}/`) && !f.address.startsWith(`blob:${self.origin}/`)) throw unreadable(f, 'Missing', 'A page reads only the files that the user gave it')
  return f.address.replace(/#.*$/s, '')
}
const itemsOf = (f: FilePanelFile, type: string | null, text: () => string): FilePanelItem[] => {
  if (type !== FOLDER) throw unreadable(f, 'Failed', 'It is no folder')
  return (JSON.parse(text()) as { file: FilePanelFile, folder: boolean, bytes: number }[]).map(i => ({ ...i, bytes: BigInt(i.bytes) }))
}

/** For work, which may wait. */
export function files(): FilePanelFiles {
  const blob = async (f: FilePanelFile) => { const at = given(f); try { return await (await fetch(at)).blob() } catch { throw unreadable(f, 'Missing', GONE) } }
  const bytes = async (f: FilePanelFile, b: Blob) => { try { return new Uint8Array(await b.arrayBuffer()) } catch { throw unreadable(f, 'Missing', GONE) } }
  return {
    read: async f => bytes(f, await blob(f)),
    first: async (f, most) => bytes(f, (await blob(f)).slice(0, Number(most))),
    async list(f) { const b = await blob(f), text = b.type === FOLDER ? await b.text() : ''; return itemsOf(f, b.type, () => text) },
  }
}
/** For the page, which stands still meanwhile: large files belong into work. */
export function filesAtOnce(): FilePanelFiles {
  const got = (f: FilePanelFile, most?: number) => {
    const ask = new XMLHttpRequest()
    ask.open('GET', given(f), false)
    if (most !== undefined) ask.setRequestHeader('range', `bytes=0-${most - 1}`)
    // The only way to bytes without waiting that the thread of a page has.
    ask.overrideMimeType('text/plain; charset=x-user-defined')
    try { ask.send() } catch { throw unreadable(f, 'Missing', GONE) }
    const all = ask.responseText, n = Math.min(all.length, most ?? all.length), out = new Uint8Array(n)
    for (let i = 0; i < n; i++) out[i] = all.charCodeAt(i)
    return { out, type: ask.getResponseHeader('content-type') }
  }
  return {
    read: f => got(f).out,
    first: (f, most) => !most || empty.has(given(f)) ? new Uint8Array() : got(f, Number(most)).out,
    list: f => { const { out, type } = got(f); return itemsOf(f, type, () => new TextDecoder().decode(out)) },
  }
}

/** Only the page has them. */
export const clipboardElsewhere = (): ClipboardClipboard => { const no = (): never => { throw new Error('the clipboard is for the page and not for work') }; return { kinds: no, read: no, write: no, turn: no } }
export const panelsElsewhere = (): FilePanelFilePanels => { const no = (): never => { throw new Error('panels are for the page and not for work') }; return { choose: no, save: no, place: no, has_paths: no, answer: no, end: no } }
