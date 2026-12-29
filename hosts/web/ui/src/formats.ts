// Numbers, dates, lists and names as they are written where the reader lives: what the browser knows of that.
import { reads } from './languages.ts'
import type { FormatsDigits, FormatsFormats, FormatsLong, FormatsNamed, FormatsStyle } from './wire.gen.ts'

/** With "" it is the first language of the user, and so it is with one that nobody can read. */
const read = new Map<string, string | undefined>()
function tag(locale: string): string | undefined {
  if (!locale) return reads()[0]
  if (!read.has(locale)) { let to: string | undefined; try { to = Intl.getCanonicalLocales(locale)[0] } catch { to = reads()[0] } read.set(locale, to) }
  return read.get(locale)
}

/** It takes far longer to make one of them than to use it. */
const made = new Map<string, unknown>()
function kept<T>(what: string, locale: string, how: string, make: (locale: string | undefined) => T): T {
  const to = tag(locale), key = `${what} ${to} ${how}`
  let one = made.get(key) as T | undefined
  if (one === undefined) { if (made.size > 200) made.clear(); made.set(key, one = make(to)) }
  return one
}

/** Browsers take no more digits than that. */
const digits = (n: bigint | null) => n === null ? undefined : Number(n > 100n ? 100n : n)
function styled(s: FormatsStyle): Intl.NumberFormatOptions {
  if (s.is === 'Percent') return { style: 'percent' }
  return s.is === 'Money' && /^[a-z]{3}$/i.test(s[0]) ? { style: 'currency', currency: s[0] } : {}
}
function number(x: number, locale: string, d: FormatsDigits): string {
  const least = digits(d.least), most = digits(d.most), how = `${d.style.is} ${d.style.is === 'Money' ? d.style[0] : ''} ${d.groups} ${least} ${most}`
  return kept('number', locale, how, to => new Intl.NumberFormat(to, { ...styled(d.style), useGrouping: d.groups,
    ...least !== undefined && { minimumFractionDigits: least }, ...most !== undefined && { maximumFractionDigits: Math.max(most, least ?? 0) } })).format(x)
}

/** The signs that numbers are written with there. */
const signs = (locale: string) => kept('signs', locale, '', to => {
  const plain = new Intl.NumberFormat(to, { useGrouping: false }), parts = new Intl.NumberFormat(to).formatToParts(-1234567.5), of = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  return { figures: Array.from({ length: 10 }, (_, i) => plain.format(i)), point: of('decimal') || '.', group: of('group'), minus: of('minusSign') }
})
function numberIn(text: string, locale: string): number | null {
  const { figures, point, group, minus } = signs(locale)
  let out = ''
  for (const c of text.trim().replace(/[\u200e\u200f\u061c]/g, '')) {
    const n = figures.indexOf(c)
    if (n >= 0) out += n
    else if (c === point) out += '.'
    // Between thousands there is a space of one kind or another, and an apostrophe of one kind or another.
    else if (c === group || /\s/.test(group) && /\s/.test(c) || group === '’' && c === "'") continue
    else if (c === '-' || c === '\u2212' || c === minus.replace(/[\u200e\u200f\u061c]/g, '')) out += '-'
    else out += c
  }
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(out) ? Number(out) : null
}

const LENGTHS = { No: undefined, Short: 'short', Medium: 'medium', Long: 'long', Full: 'full' } as const
const dated = (locale: string, day: FormatsLong, time: FormatsLong, zone: string) => kept('date', locale, `${day} ${time} ${zone}`, to => {
  const how: Intl.DateTimeFormatOptions = { dateStyle: LENGTHS[day], timeStyle: LENGTHS[time] }
  try { return new Intl.DateTimeFormat(to, zone ? { ...how, timeZone: zone } : how) } catch { return new Intl.DateTimeFormat(to, how) }
})

const NAMES: Record<FormatsNamed, Intl.DisplayNamesType> = { Language: 'language', Country: 'region', Script: 'script', Currency: 'currency' }
const parts = (text: string, locale: string, granularity: 'word' | 'sentence') => [...kept('parts', locale, granularity, to => new Intl.Segmenter(to, { granularity })).segment(text)]

/** For the page and for work. */
export const formats: FormatsFormats = {
  number, number_in: numberIn,
  date: (t, locale, w) => w.day === 'No' && w.time === 'No' ? '' : dated(locale, w.day, w.time, w.zone).format(Number(t.ns / 1_000_000n)),
  from_now: (count, unit, locale, words) => kept('from now', locale, String(words), to => new Intl.RelativeTimeFormat(to, { numeric: words ? 'auto' : 'always' })).format(Number(count), unit.toLowerCase() as Intl.RelativeTimeFormatUnit),
  list: (items, locale) => kept('list', locale, '', to => new Intl.ListFormat(to, { type: 'conjunction' })).format(items),
  name_of(what, code, locale) {
    const names = kept('names', locale, what, to => new Intl.DisplayNames(to ?? 'en', { type: NAMES[what], fallback: 'none' }))
    // What is no code at all is an error to them.
    try { return names.of(code) ?? null } catch { return null }
  },
  compare: (a, b, locale, o) => BigInt(Math.sign(kept('order', locale, `${o.numbers} ${o.same_case} ${o.same_accents}`, to => new Intl.Collator(to, { numeric: o.numbers,
    sensitivity: o.same_case ? o.same_accents ? 'base' : 'accent' : o.same_accents ? 'case' : 'variant' })).compare(a, b))),
  words: (text, locale) => parts(text, locale, 'word').filter(p => p.isWordLike).map(p => p.segment),
  sentences: (text, locale) => parts(text, locale, 'sentence').map(p => p.segment),
  languages: reads,
}
