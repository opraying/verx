// node|bun wrong.mjs node|bun APP.wasm PORT: an entry whose list is wrong. It must not listen.
import { readFileSync } from 'node:fs'
import { serve } from '../../server/guest/hosts/host.ts'
import { requests } from '../../server/guest/hosts/requests.ts'
const [js, wasm, port] = process.argv.slice(2), { listen } = await import(`../../server/guest/hosts/${js}.ts`)
const answer = serve(new WebAssembly.Module(readFileSync(wasm)))
listen(Number(port), async r => answer(r, [requests({ to: ['https://*.algolia.com'] })]))
