// node node.ts APP.wasm PORT [MS that an answer of the database takes, at most]
import { readFileSync } from 'node:fs'
import { clock, database, environment, random } from '../../../server/guest/hosts/abilities.ts'
import { table, TABLE } from '../../../server/guest/hosts/cached.ts'
import { folder } from '../../../server/guest/hosts/folder.ts'
import { serve } from '../../../server/guest/hosts/host.ts'
import { listen, sqlite } from '../../../server/guest/hosts/node.ts'
import { limits, room, SECRETS, SETTINGS, slow, TABLES, without } from './trial.ts'

// `verx pack` puts the Wasm beside this, and then PORT says where to listen.
const [file = new URL('./app.wasm', import.meta.url), port = process.env.PORT ?? '8080', ms] = process.argv.slice(2)
const answer = serve(new WebAssembly.Module(readFileSync(file))), db = sqlite(process.env.DB ?? ':memory:', TABLES + '; ' + TABLE), files = folder(process.env.FILES ?? 'files')
listen(Number(port), r => answer(r, without(process.env, [slow(database(db), Number(ms ?? 0)), slow(table(db, room(r)), Number(ms ?? 0)), slow(files, Number(ms ?? 0)), clock(), environment(process.env, SETTINGS, SECRETS), random()])), limits(process.env))
