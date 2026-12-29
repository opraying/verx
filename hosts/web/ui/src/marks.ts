// The files of the app by what is in them: `scripts/web.py build` says of each the first 16 digits of its SHA-256, and that is part of its address. A browser may keep such a file for good, for another
// one has another address; whether it does is for the server to say (`serving.Pages`). Without them all is as before: the browser asks each time whether the file is still the same.
export type Marks = Record<string, string>
const MARK = /^[0-9a-f]{16}$/

/** What a page has written in `data-marks`. */
export function marksOf(said: string | undefined): Marks {
  if (!said) return {}
  try { return Object.fromEntries(Object.entries(JSON.parse(said) as object).filter((x): x is [string, string] => typeof x[1] === 'string' && MARK.test(x[1]))) } catch { return {} }
}
/** The address of a file beside the app. */
export function at(name: string, files: URL, marks: Marks): URL {
  const to = new URL(name, files), mark = Object.hasOwn(marks, name) && marks[name]
  if (mark) to.search = 'v=' + mark
  return to
}
