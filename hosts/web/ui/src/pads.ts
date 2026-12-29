// Game controllers: caps/pads, by what a browser knows of them. It tells of none before a button of it was pressed while the page is seen.
import { Failed } from './bytes.ts'
import type { Turn } from './given.ts'
import type { PadsPad, PadsPads, PadsShake, TroubleTrouble } from './wire.gen.ts'

const CHANGED = 'pads.changed', NO_MOTOR = 'This controller has nothing that shakes', GONE = 'This controller is not there any more'
/** Where each of `pads.BUTTONS` is among those of a browser, in its layout called "standard". */
const PLACES = [0, 1, 2, 3, 4, 5, 6, 7, 9, 12, 13, 14, 15, 8, 16, 10, 11]
const RUMBLE = 'dual-rumble'
/** No browser shakes longer at once. */
const LONGEST = 5000
const missing = (why: string) => new Failed<TroubleTrouble>({ kind: 'Missing', why })

/** Chrome writes "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)", Firefox "054c-0ce6-DualSense Wireless Controller", Safari "DualSense Wireless Controller Extended Gamepad". */
export function nameOf(id: string): { name: string, family: PadsPad['family'] } {
  const maker = (/Vendor: ([0-9a-f]{4})/i.exec(id) ?? /^([0-9a-f]{1,4})-[0-9a-f]{1,4}-/i.exec(id))?.[1]?.toLowerCase().padStart(4, '0')
  const name = id.replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, '').replace(/\s*\((?=[^)]*(?:GAMEPAD|Vendor:))[^)]*\)\s*$/i, '').replace(/\s+Extended Gamepad$/i, '').trim()
  const family = maker === '054c' ? 'PlayStation' : maker === '045e' ? 'Xbox' : maker === '057e' ? 'Nintendo'
    : /xbox|xinput|x-box|elite series|microsoft controller/i.test(id) ? 'Xbox' : /playstation|dualsense|dualshock|ps[345]|sony/i.test(id) ? 'PlayStation'
    : /nintendo|joy-?con|switch|pro controller|gamecube|wiimote|wii u/i.test(id) ? 'Nintendo' : 'Other'
  return { name, family }
}
/** Not in every browser, and not of every controller. */
const motorOf = (p: Gamepad): GamepadHapticActuator | null => {
  const m = (p as { vibrationActuator?: (GamepadHapticActuator & { effects?: readonly string[] }) | null }).vibrationActuator
  return m && typeof m.playEffect === 'function' && (!m.effects || m.effects.includes(RUMBLE)) ? m : null
}
/** Down is more in a browser, and up is more for an app. Where the layout is not known, nobody can say which button is which: then none is pressed. */
export function padOf(p: Gamepad, number: bigint): PadsPad {
  const known = p.mapping === 'standard', at = (i: number) => known ? p.axes[i] ?? 0 : 0
  return { number, ...nameOf(p.id), left: { x: at(0), y: 0 - at(1) }, right: { x: at(2), y: 0 - at(3) }, pressed: known ? PLACES.map(i => p.buttons[i]?.value ?? 0) : [], battery: null, charging: false, shakes: motorOf(p) !== null }
}

export function pads(turn: Turn): PadsPads {
  let follows: AbortController | null = null, last = 0n
  /** By where the browser has it: another one may come to the same place later. */
  const numbers = new Map<number, bigint>(), shaking = new Map<bigint, object>()
  // A page in a frame may be forbidden to ask.
  const all = (): Gamepad[] => { try { return (navigator.getGamepads?.() ?? []).filter(p => p !== null && p.connected) as Gamepad[] } catch { return [] } }
  const number = (p: Gamepad) => { let n = numbers.get(p.index); if (n === undefined) numbers.set(p.index, n = ++last); return n }
  const still = (p: Gamepad) => { shaking.delete(number(p)); void motorOf(p)?.reset().catch(() => {}) }
  const end = () => { if (!follows) return; for (const p of all()) if (shaking.has(number(p))) still(p); follows.abort(); follows = null; numbers.clear(); shaking.clear() }
  turn.ends.addEventListener('abort', end)
  return {
    follow() {
      if (follows) return
      follows = new AbortController()
      const { signal } = follows
      addEventListener('gamepadconnected', () => turn.ring(CHANGED), { signal })
      addEventListener('gamepaddisconnected', e => { const n = numbers.get(e.gamepad.index); if (n !== undefined) shaking.delete(n); numbers.delete(e.gamepad.index); turn.ring(CHANGED) }, { signal })
      // Of those that another part of the page knows already there is no news.
      if (all().length) turn.ring(CHANGED)
    },
    now: () => follows ? all().map(p => padOf(p, number(p))) : [],
    shake(which, how) {
      const p = follows && all().find(p => number(p) === which)
      if (!p) throw missing(GONE)
      const motor = motorOf(p)
      if (!motor) throw missing(NO_MOTOR)
      const [strong, weak] = [how.rumble, how.buzz].map(x => Math.min(Math.max(x, 0), 1)) as [number, number]
      if (!strong && !weak) return still(p)
      const mine = {}
      shaking.set(which, mine)
      const go = (left: number): void => void motor.playEffect(RUMBLE, { duration: Math.min(left, LONGEST), strongMagnitude: strong, weakMagnitude: weak }).then(how => {
        if (shaking.get(which) !== mine) return
        if (how === 'complete' && left > LONGEST) go(left - LONGEST); else shaking.delete(which)
      }, () => { if (shaking.get(which) === mine) shaking.delete(which) })
      go(Math.min(Math.max(Number(how.ms), 10), 30000))
    },
    end,
  }
}
/** Only a page has them. */
export const padsElsewhere = (): PadsPads => ({ follow() {}, now: () => [], shake() { throw missing('Only the page has the controllers, and not work') }, end() {} })
