// Where the device is, as the browser knows it. It asks the user the first time.
import type { Turn } from './given.ts'
import type { LocationFound, LocationLocator, LocationSpot, TroubleTrouble } from './wire.gen.ts'

const MOVED = 'location.moved'
/** Within that it takes satellites, which cost of the battery: as on the phones. */
const CLOSE = 100
/** What is known already is good enough if it is not older. */
const FRESH = 120_000
const LOOKING: LocationFound = { is: 'Looking' }
const not = (kind: TroubleTrouble['kind'], why: string): LocationFound => ({ is: 'Not', 0: { kind, why } })

/** In meters, near enough for whether it is worth telling. */
function far(a: LocationSpot, b: LocationSpot): number {
  const over = Math.abs(a.east - b.east), across = Math.min(over, 360 - over) * Math.cos((a.north + b.north) * Math.PI / 360)
  return Math.hypot(a.north - b.north, across) * 111_195
}

export function location(turn: Turn): LocationLocator {
  let watch: number | null = null, found = LOOKING, told: LocationSpot | null = null
  const end = () => { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; found = LOOKING; told = null }
  turn.ends.addEventListener('abort', end)
  return {
    follow(meters) {
      end()
      if (!navigator.geolocation) { found = not('Missing', 'This browser does not know where it is'); return }
      if (!isSecureContext) { found = not('Missing', 'A browser says where it is only to a page that came by https'); return }
      const mine = watch = navigator.geolocation.watchPosition(({ coords }) => {
        if (watch !== mine) return
        const at = { north: coords.latitude, east: coords.longitude, within: coords.accuracy }
        found = { is: 'At', 0: at }
        if (told && far(told, at) < meters && at.within >= told.within) return
        told = at
        turn.ring(MOVED)
      }, e => {
        if (watch !== mine) return
        // It goes on looking, and what was found before is still the best there is.
        if (e.code !== e.PERMISSION_DENIED && told) return
        found = e.code === e.PERMISSION_DENIED ? not('Refused', 'The user does not let this page know where it is') : not('NotNow', 'The browser cannot find out where it is')
        turn.ring(MOVED)
      }, { enableHighAccuracy: meters < CLOSE, maximumAge: FRESH })
    },
    now: () => found,
    end,
  }
}
/** Only the page is told. */
export const locationElsewhere = (): LocationLocator => ({ follow() {}, now: () => not('Missing', 'Only the page can know where it is, and not work'), end() {} })
