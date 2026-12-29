// What a request gets in each of the hosts. Only where it is kept what was heard is another in each.
import { clock, environment, type Ability } from '../../../../server/guest/hosts/abilities.ts'
import { Lacks } from '../../../../server/guest/hosts/host.ts'
import { requests } from '../../../../server/guest/hosts/requests.ts'

/** As `Direct` in apps/reader/api has it: nobody else is asked. */
const TO = ['https://hn.algolia.com'], SETTINGS = ['READER_LIST_SECONDS', 'READER_THREAD_SECONDS', 'READER_SEARCH_SECONDS']
/** As in `reader_server`. */
export const ROOM = { entries: 2000 }

export function given(env: Record<string, unknown>, kept: Ability): Ability[] {
  for (const name of SETTINGS) { const v = env[name]; if (v !== undefined && !(typeof v === 'string' && /^\d{1,9}$/.test(v))) throw new Lacks(`${name} is a text with a number of seconds, not ${JSON.stringify(v)}`) }
  return [kept, requests({ to: TO }), clock(), environment(env, SETTINGS, [])]
}
