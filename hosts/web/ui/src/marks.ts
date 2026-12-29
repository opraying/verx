// The files of the app by what is in them: `scripts/web.py build` says of each the first 16 digits of its SHA-256, and that is part of its address. A browser may keep such a file for good, for another
// one has another address; whether it does is for the server to say (`serving.Pages`). Without them all is as before: the browser asks each time whether the file is still the same.
// `apart`: each lies in a folder of that name, `f/MARK/app.wasm`, as a site of plain files has it. While such a site is made anew, `app.wasm?v=MARK` could still be the file from before, and a
// browser would keep that under the new mark. In a folder of its own it is there or it is not.
export interface Marks { readonly of: Readonly<Record<string, string>>, readonly apart: boolean }
export const UNMARKED: Marks = { of: {}, apart: false }
const MARK = /^[0-9a-f]{16}$/

/** What a page has written in `data-marks`. */
export function marksOf(said: string | undefined, apart: boolean): Marks {
  if (!said) return UNMARKED
  try { return { of: Object.fromEntries(Object.entries(JSON.parse(said) as object).filter((x): x is [string, string] => typeof x[1] === 'string' && MARK.test(x[1]))), apart } } catch { return UNMARKED }
}
/** The address of a file of the app, whose folder is `files`. */
export function at(name: string, files: URL, { of, apart }: Marks): URL {
  const mark = Object.hasOwn(of, name) && of[name]
  if (mark && apart) return new URL(`f/${mark}/${name}`, files)
  const to = new URL(name, files)
  if (mark) to.search = 'v=' + mark
  return to
}

/** The folder of the app that a script of ours lies in, and whether by what is in it. What the app keeps in the browser goes by that folder, so it is the same for every version. */
export function folderOf(script: string): { files: URL, apart: boolean } {
  const url = new URL(script), apart = /\/f\/[0-9a-f]{16}\/[^/]*$/.test(url.pathname)
  return { files: new URL(apart ? '../../' : '.', url), apart }
}
