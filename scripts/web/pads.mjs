// `node pads.mjs`: what a browser says of a game controller is what caps/pads says of one: `scripts/web.py check`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { nameOf, padOf } from '../../hosts/web/ui/src/pads.ts'

for (const [id, name, family] of [
  ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'DualSense Wireless Controller', 'PlayStation'], ['54c-ce6-Wireless Controller', 'Wireless Controller', 'PlayStation'],
  ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'Xbox 360 Controller', 'Xbox'], ['Xbox Wireless Controller Extended Gamepad', 'Xbox Wireless Controller', 'Xbox'], ['045e-02ea-Controller', 'Controller', 'Xbox'],
  ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'Pro Controller', 'Nintendo'], ['Joy-Con (L) (Vendor: 057e Product: 2006)', 'Joy-Con (L)', 'Nintendo'], ['USB Gamepad (Vendor: 0079 Product: 0006)', 'USB Gamepad', 'Other'], ['', '', 'Other'],
]) assert.deepEqual(nameOf(id), { name, family }, id)

// The numbers of the W3C's picture of the standard layout, by the names that the app has for them.
const blood = readFileSync('caps/pads/pads.blood', 'utf8'), names = /BUTTONS: \[Button; \d+\] = \[([^\]]*)\]/.exec(blood)[1].split(',').map(n => n.trim().slice(1))
const standard = ['A', 'B', 'X', 'Y', 'LeftShoulder', 'RightShoulder', 'LeftTrigger', 'RightTrigger', 'Options', 'Menu', 'LeftStick', 'RightStick', 'Up', 'Down', 'Left', 'Right', 'Home']
const pad = (down, mapping = 'standard', more = {}) => padOf({ id: 'x', mapping, axes: [0.25, 1, -1, 0], buttons: standard.map(n => ({ value: n === down ? 0.75 : 0 })), ...more }, 1n)
assert.equal(names.length, standard.length)
for (const n of names) assert.deepEqual(pad(n).pressed.flatMap((x, i) => x ? [names[i], x] : []), [n, 0.75])
assert.deepEqual([pad('A').left, pad('A').right], [{ x: 0.25, y: -1 }, { x: -1, y: 0 }])
assert.deepEqual([pad('A', '').left, pad('A', '').pressed], [{ x: 0, y: 0 }, []])
// One without the button in the middle has fewer.
assert.equal(pad('A', 'standard', { buttons: [{ value: 1 }] }).pressed.length, names.length)
assert.deepEqual([null, {}, { playEffect() {} }, { playEffect() {}, effects: ['trigger-rumble'] }, { playEffect() {}, effects: ['dual-rumble'] }].map(vibrationActuator => pad('A', 'standard', { vibrationActuator }).shakes), [false, false, true, false, true])
console.log('ok   the buttons of a controller are where they are on it')
