// Files that are dragged in from outside or pasted into a field, as ui/engine/host/drops.blood tells of them. In place of a path the app gets an address: see given.ts.
import { droppedFolder, lent } from './given.ts'
import type { Page } from './page.ts'
import type { UiCoreHostPropValue } from './wire.gen.ts'

const FILES = 512

export class Files {
  constructor(page: Page) {
    const { root } = page.dom, { whole, ends: signal } = page.ground
    let over: bigint | null = null
    const holds = (e: DragEvent) => e.dataTransfer?.types.includes('Files') === true
    const tell = (uid: bigint, ...what: UiCoreHostPropValue[]) => page.tell(uid, { is: 'Custom', 0: 'files', 1: what })
    const to = (uid: bigint | null) => {
      if (uid === over) return
      const was = over
      over = uid
      if (was !== null) tell(was, { is: 'Str', 0: 'left' })
      if (uid !== null) tell(uid, { is: 'Str', 0: 'over' })
    }
    const who = (e: Event) => { const s = page.dom.spec(e.target); return (s && page.nodes(s.uid!).find(n => Number(n.props.events ?? 0) & FILES && !n.props.disabled)?.uid) ?? null }
    root.addEventListener('dragover', e => { if (!holds(e)) return; const uid = who(e); to(uid); if (uid !== null) { e.preventDefault(); e.stopPropagation(); e.dataTransfer!.dropEffect = 'copy' } })
    root.addEventListener('dragleave', e => { if (!(e.relatedTarget instanceof Element && root.contains(e.relatedTarget))) to(null) })
    root.addEventListener('drop', e => {
      if (!holds(e)) return
      const uid = who(e), entries = [...e.dataTransfer!.items].map(i => i.kind === 'file' ? { entry: i.webkitGetAsEntry(), file: i.getAsFile() } : null).filter(x => x !== null), box = uid === null ? undefined : page.dom.at.get(uid)?.getBoundingClientRect()
      to(null)
      if (uid === null || !box) return
      e.preventDefault()
      e.stopPropagation()
      const x = e.clientX - box.left, y = e.clientY - box.top
      const drop = (all: string[]) => { if (all.length && page.way(uid).length) tell(uid, { is: 'Str', 0: 'dropped' }, { is: 'Num', 0: x }, { is: 'Num', 0: y }, ...all.map(a => ({ is: 'Str' as const, 0: a }))) }
      const isFolder = (n: FileSystemEntry | null): n is FileSystemDirectoryEntry => n?.isDirectory === true
      const at = (f: File | null) => f ? [lent(f, f.name)] : []
      // What is in a folder the browser tells only by and by.
      if (entries.some(n => isFolder(n.entry))) void Promise.all(entries.map(async n => isFolder(n.entry) ? [(await droppedFolder(n.entry)).address] : at(n.file))).then(all => drop(all.flat()))
      else drop(entries.flatMap(n => at(n.file)))
    })
    // A picture or files, and not the picture that a spreadsheet or a page adds to its text.
    root.addEventListener('paste', e => {
      const field = e.target, files = [...e.clipboardData?.files ?? []], uid = who(e)
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || field.readOnly || uid === null || !files.length) return
      if (e.clipboardData!.getData('text/plain') && files.every(f => f.type.startsWith('image/') && f.name === 'image.png')) return
      const box = page.dom.at.get(uid)?.getBoundingClientRect(), own = field.getBoundingClientRect()
      if (!box) return
      e.preventDefault()
      e.stopPropagation()
      tell(uid, { is: 'Str', 0: 'dropped' }, { is: 'Num', 0: own.left + own.width / 2 - box.left }, { is: 'Num', 0: own.top + own.height / 2 - box.top }, ...files.map(f => ({ is: 'Str' as const, 0: lent(f, f.name) })))
    })
    // Beside every place for them a browser would leave the app and show the file.
    if (whole) for (const kind of ['dragover', 'drop'] as const) addEventListener(kind, e => { if (!holds(e)) return; e.preventDefault(); e.dataTransfer!.dropEffect = 'none' }, { signal })
  }
}
