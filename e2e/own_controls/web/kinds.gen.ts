// The types of "dev.blood.stars", and their bytes. Written by scripts/web.py types: do not edit.
import type { Reader, Writer } from 'ui_web/bytes.ts'
import type { Kind } from 'ui_web/own.ts'

// own_trial.Look
export interface OwnTrialLook { name: string, stars: number, of: number, words: Array<string> }
export function takeOwnTrialLook(r: Reader): OwnTrialLook { return { name: r.str(), stars: r.u32(), of: r.u32(), words: r.many(() => r.str()) } }
export function putOwnTrialLook(w: Writer, x: OwnTrialLook) { w.str(x.name); w.u32(x.stars); w.u32(x.of); w.many(x.words, x => w.str(x)) }

// own_trial.Said
export type OwnTrialSaid =
  | { is: 'Rated', 0: number }
  | { is: 'Left', by: string }
export function takeOwnTrialSaid(r: Reader): OwnTrialSaid {
  switch (r.tag()) {
    case 0: return { is: 'Rated', 0: r.u32() }
    case 1: return { is: 'Left', by: r.str() }
    default: return r.wrong('own_trial.Said')
  }
}
export function putOwnTrialSaid(w: Writer, x: OwnTrialSaid) {
  switch (x.is) {
    case 'Rated': w.tag(0); w.u32(x[0]); break
    case 'Left': w.tag(1); w.str(x.by); break
  }
}

export const KIND: Kind<OwnTrialLook, OwnTrialSaid> = { name: 'dev.blood.stars', shape: 11650806426481189752n, look: r => takeOwnTrialLook(r), said: (w, x) => putOwnTrialSaid(w, x) }
