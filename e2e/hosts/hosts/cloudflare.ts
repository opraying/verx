// A Worker. With USE = 'D1' it answers by itself, from the D1 that is bound as DB; else it hands the request to a Durable Object, which has its data beside it.
// `app.wasm` lies beside this when it is bundled.
import { DurableObject } from 'cloudflare:workers'
import module from './app.wasm'
import { clock, database, environment, random, type Engine } from '../../../server/guest/hosts/abilities.ts'
import { r2, type R2 } from '../../../server/guest/hosts/blobs.ts'
import { kv, type KV } from '../../../server/guest/hosts/cached.ts'
import { d1, type D1 } from '../../../server/guest/hosts/d1.ts'
import { durable, type Storage } from '../../../server/guest/hosts/durable.ts'
import { serve } from '../../../server/guest/hosts/host.ts'
import { SECRETS, SETTINGS, slow, TABLES, without } from './trial.ts'

interface Env extends Record<string, unknown> { USE: string, SLOW: number, DB: D1, CACHED: KV, FILES: R2, JOTS: { get(id: unknown): { fetch(r: Request): Promise<Response> }, idFromName(name: string): unknown } }
const answer = serve(module)
const given = (engine: Engine, env: Env) => without(env, [slow(database(engine), env.SLOW), slow(kv(env.CACHED), env.SLOW), slow(r2(env.FILES), env.SLOW), clock(), environment(env, SETTINGS, SECRETS), random()])

export class Jots extends DurableObject {
  declare ctx: { storage: Storage }
  declare env: Env
  constructor(ctx: unknown, env: unknown) { super(ctx, env); this.ctx.storage.sql.exec(TABLES) }
  fetch(request: Request) { return answer(request, given(durable(this.ctx.storage), this.env)) }
}

export default { fetch(request: Request, env: Env) { return env.USE === 'D1' ? answer(request, given(d1(env.DB), env)) : env.JOTS.get(env.JOTS.idFromName('all')).fetch(request) } }
