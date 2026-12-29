// A Worker. CACHED is the KV with what was heard. `app.wasm` lies beside this when it is bundled.
import module from './app.wasm'
import { kv, type KV } from '../../../../server/guest/hosts/cached.ts'
import { serve } from '../../../../server/guest/hosts/host.ts'
import { given } from './given.ts'

interface Env extends Record<string, unknown> { CACHED: KV }
const answer = serve(module)
export default { fetch: async (request: Request, env: Env) => answer(request, given(env, kv(env.CACHED))) }
