// node node.ts [APP.wasm]. READER_PORT and READER_DB as for `reader_server`.
import { readFileSync } from 'node:fs'
import { listen, sqlite } from '../../../../server/guest/hosts/node.ts'
import { table, TABLE } from '../../../../server/guest/hosts/cached.ts'
import { serve } from '../../../../server/guest/hosts/host.ts'
import { given, ROOM } from './given.ts'
import { started } from './started.ts'

const { wasm, port, db: file } = started()
const answer = serve(new WebAssembly.Module(readFileSync(wasm))), db = sqlite(file, TABLE)
listen(port, async r => answer(r, given(process.env, table(db, ROOM))))
