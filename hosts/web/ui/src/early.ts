// What the user did to the page of a server before the app was there: it is done again once somebody hears it. The script that keeps it is in
// ui/html/document.blood, and for an app in somebody else's page in part.blood. A real link needs none of this, the browser follows it.

export type Early = Array<{ to: Element, value?: string, on?: boolean, key?: KeyboardEventInit }> & { stop?: () => void }

/** Call this right after the page was taken over, before anything is painted. */
export function again(all: Early | undefined) {
  if (!all) return
  all.stop?.()
  all.forEach((did, i) => {
    const { to, value, on, key } = did
    if (!to.isConnected) return
    // What a browser does with a key by itself it has done, and does not do for one that comes from here.
    if (key) { to.dispatchEvent(new KeyboardEvent('keydown', { ...key, bubbles: true, cancelable: true, composed: true })); return }
    if (value === undefined) { to.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })); return }
    // Of a field only the last counts.
    if (all.findLastIndex(d => d.to === to && d.value !== undefined) !== i) return
    if (to instanceof HTMLInputElement && (to.type === 'checkbox' || to.type === 'radio')) to.checked = on === true
    else if ((to instanceof HTMLInputElement || to instanceof HTMLTextAreaElement || to instanceof HTMLSelectElement) && to.value !== value) to.value = value
    to.dispatchEvent(new Event('input', { bubbles: true }))
  })
  all.length = 0
}
/** The same as the script of part.blood, for a part that we asked for ourselves. */
export function keep(tree: ShadowRoot): Early {
  const all: Early = []
  const hear = (e: Event) => {
    const to = e.target
    if (!(to instanceof Element)) return
    const link = to.closest('a[href]')
    if (e.type === 'input') all.push({ to, value: (to as HTMLInputElement).value, on: (to as HTMLInputElement).checked })
    else if (link) { if (link instanceof HTMLAnchorElement && link.origin === location.origin) { e.preventDefault(); all.push({ to: link }) } }
    else if (!to.closest('input,textarea,select')) all.push({ to })
  }
  for (const name of ['click', 'input']) tree.addEventListener(name, hear, true)
  all.stop = () => { for (const name of ['click', 'input']) tree.removeEventListener(name, hear, true) }
  return all
}
