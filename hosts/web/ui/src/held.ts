// Which keys are held, and how a pen is: `Held` and `Stylus` of ui/engine/host/drag.blood.
import type { UiHostHeld, UiHostStylus } from './wire.gen.ts'

export type Keys = Pick<MouseEvent, 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>
export const NOBODY: UiHostHeld = { cmd: false, ctrl: false, alt: false, shift: false, clicks: 0n, pen: null }
export const held = (e: Keys, clicks = 0): UiHostHeld => ({ ...NOBODY, cmd: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, clicks: BigInt(clicks) })
/** 32 is the button of an eraser, which a pen that is turned around holds down. */
export const penOf = (e: PointerEvent): UiHostStylus | null => e.pointerType === 'pen' ? { pressure: e.pressure, tilt_x: e.tiltX, tilt_y: e.tiltY, eraser: (e.buttons & 32) !== 0 } : null
