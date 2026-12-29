// The types of "dev.blood.talk-trial", and their bytes. Written by scripts/web.py types: do not edit.
import type { Kind, Reader, Writer } from 'blood_page/talk.ts'

// talk_trial.ToPage
export type TalkTrialToPage =
  | { is: 'Show', 0: string }
  | { is: 'Count', 0: number }
export function takeTalkTrialToPage(r: Reader): TalkTrialToPage {
  switch (r.tag()) {
    case 0: return { is: 'Show', 0: r.str() }
    case 1: return { is: 'Count', 0: r.u32() }
    default: return r.wrong('talk_trial.ToPage')
  }
}
export function putTalkTrialToPage(w: Writer, x: TalkTrialToPage) {
  switch (x.is) {
    case 'Show': w.tag(0); w.str(x[0]); break
    case 'Count': w.tag(1); w.u32(x[0]); break
  }
}

// talk_trial.FromPage
export type TalkTrialFromPage =
  | { is: 'Ready' }
  | { is: 'Picked', name: string, times: bigint }
export function takeTalkTrialFromPage(r: Reader): TalkTrialFromPage {
  switch (r.tag()) {
    case 0: return { is: 'Ready' }
    case 1: return { is: 'Picked', name: r.str(), times: r.i64() }
    default: return r.wrong('talk_trial.FromPage')
  }
}
export function putTalkTrialFromPage(w: Writer, x: TalkTrialFromPage) {
  switch (x.is) {
    case 'Ready': w.tag(0); break
    case 'Picked': w.tag(1); w.str(x.name); w.i64(x.times); break
  }
}

export const KIND: Kind<TalkTrialToPage, TalkTrialFromPage> = { name: 'dev.blood.talk-trial', shape: 9728471150654156678n, look: r => takeTalkTrialToPage(r), said: (w, x) => putTalkTrialFromPage(w, x) }
