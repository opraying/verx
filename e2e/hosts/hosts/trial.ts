// What the hosts of this app have in common.
import type { Ability } from '../../../server/guest/hosts/abilities.ts'
import type { Room } from '../../../server/guest/hosts/cached.ts'
import type { Limits } from '../../../server/guest/hosts/process.ts'

export const TABLES = 'create table if not exists jots (id integer primary key, text text not null unique); create table if not exists counts (name text primary key, n integer not null)'
export const SETTINGS = ['GREETING'], SECRETS = ['SECRET']
/** Few enough for ask.mjs to fill them. end.mjs has others, in LIMITS. */
export const limits = (env: Record<string, unknown>): Limits => ({ at_once: 50, wait: 2000, ...JSON.parse(String(env.LIMITS ?? '{}')) })
/** As an entry that forgot one: WITHOUT is the name of its service. */
export const without = (env: Record<string, unknown>, all: Ability[]) => all.filter(a => !a.answers.some(o => !!env.WITHOUT && o.name.startsWith(env.WITHOUT + '.')))
/** A request may say that it comes so many seconds later, and how many there is room for. */
export const room = (r: Request): Room => ({ now: () => Date.now() + 1000 * Number(r.headers.get('later') ?? 0), entries: Number(r.headers.get('room') ?? 10_000) })
/** Each answer comes later, and each time after another while, so that requests come between each other. */
export const slow = (a: Ability, ms: number): Ability => !ms ? a : { ...a, answers: a.answers.map(o => ({ ...o, answer: async (r, beside) => { const said = await o.answer(r, beside); await new Promise(done => setTimeout(done, Math.random() * ms)); return said } })) }
