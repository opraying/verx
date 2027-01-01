// Every property and event of the engine is known to hosts/web/ui/src, or stands in hosts/web/ui/not_here.tsv with the reason.
// A name that the page does not know is passed over without a word, so nobody would hear of it otherwise.
//     node scripts/web/names.mjs            fails if that is not so
//     node scripts/web/names.mjs missing    also says what could be made and is not
import { readdirSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url).pathname
const read = at => readFileSync(root + at, 'utf8')
const below = (at, ending) => readdirSync(root + at, { recursive: true }).filter(f => f.endsWith(ending)).map(f => `${at}/${f}`)

const names = read('ui/engine/host/names.blood')
const list = names.match(/const PROPS: \[str; \d+\] = \[([^\]]*)\]/)
if (!list) throw Error('PROPS is not in ui/engine/host/names.blood as it was')
const props = [...list[1].matchAll(/"([^"]+)"/g)].map(m => m[1])

// An event of ours is a constant that stands in a `Custom` with arguments, or is what the name of one is compared with. One without arguments is a kind of node.
const blood = ['ui/core', 'ui/engine/host'].flatMap(at => below(at, '.blood')).filter(f => !f.endsWith('_tests.blood')).map(read)
const words = new Map(blood.filter(t => /^namespace ui_host$/m.test(t)).flatMap(t => [...t.matchAll(/^(?:pub )?const (\w+): str = "([^"]*)"/gm)].map(m => [m[1], m[2]])))
const events = new Set()
for (const line of blood.join('\n').split('\n')) {
  if (/^\s*\/\//.test(line)) continue
  for (const [, name] of line.matchAll(/Custom\((?:ui_host\.)?([A-Z_]+)(?:\.clone\(\))?, /g)) if (words.has(name)) events.add(words.get(name))
  if (/Custom\(\w+, \w+\)/.test(line)) for (const [, name, word] of line.matchAll(/name [!=]= (?:(?:ui_host\.)?([A-Z_]+)|"(\w+)")/g)) if (word ?? words.has(name)) events.add(word ?? words.get(name))
}
// `DropStep.read` and others compare further down. Every constant that says so is one too.
for (const t of blood) for (const m of t.matchAll(/^\/\/\/ The (?:name of the )?event [^\n]*\n(?:\/\/\/[^\n]*\n)*(?:pub )?const \w+: str = "([^"]*)"/gm)) events.add(m[1])

// Without what is only said about them.
const page = below('hosts/web/ui/src', '.ts').filter(f => !f.endsWith('.gen.ts')).map(read).join('\n').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const has = pattern => new RegExp(pattern).test(page)
const quoted = name => `['"]${name}['"]`
/** Read off a node, or, if nobody would mistake the name for a word of CSS, in a list of names. */
const knows = {
  prop: name => has(`(?:props|\\bp)\\??\\.${name}(?![\\w-])`) || has(`(?:props|\\bp)\\[${quoted(name)}\\]`) || /^__|^follow_/.test(name) && has(quoted(name)),
  event: name => has(`\\b0: ${quoted(name)}|tell\\(\\w+, \\w+, ${quoted(name)}`) || name.startsWith('__') && has(quoted(name)),
}

const table = read('hosts/web/ui/not_here.tsv').split('\n').filter(l => l && !l.startsWith('#')).map(l => l.split('\t'))
const wrong = []
const all = { prop: new Set(props), event: events }
for (const row of table) {
  const [sort, name, how, why] = row
  if (row.length !== 4 || !all[sort] || !['never', 'missing'].includes(how) || !why) wrong.push(`not_here.tsv: "${row.join(' ')}" is not a sort, a name, never or missing, and why`)
  else if (!all[sort].has(name)) wrong.push(`not_here.tsv: the engine has no ${sort} ${name} any more`)
  else if (knows[sort](name)) wrong.push(`not_here.tsv: the page knows the ${sort} ${name} by now: take the line out`)
}
for (const sort of ['prop', 'event']) for (const name of all[sort]) {
  if (!knows[sort](name) && !table.some(r => r[0] === sort && r[1] === name)) wrong.push(`the page does nothing with the ${sort} ${name}: make it in hosts/web/ui/src, or say in hosts/web/ui/not_here.tsv why not`)
}
const missing = table.filter(r => r[2] === 'missing')
if (process.argv[2] === 'missing') for (const [sort, name, , why] of missing) console.log(`${sort} ${name}: ${why}`)
for (const w of wrong) console.error(w)
console.log(`names: ${props.length} properties and ${events.size} events, ${missing.length} of them missing in the page`)
if (wrong.length) process.exit(1)
