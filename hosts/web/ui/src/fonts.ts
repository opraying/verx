// The fonts that come with an app, as rules of the page: a browser passes over them in a shadow. ui/html/assets.blood writes the same on the server.

/** In thousandths of the size of the font. */
export interface Room { ascent: number, descent: number, gap: number, width: number }
export interface Face { family: string, src: string, weight: number, heaviest: number, italic: boolean, room: Room | null }

const wornFor = (weight: number, heaviest: number, italic: boolean) => `font-weight:${weight}${heaviest > weight ? ` ${heaviest}` : ''};font-style:${italic ? 'italic' : 'normal'}`
const partOf = (a: number, b: number) => Math.floor((a * 2 + b) / (b * 2))
const hundredths = (n: number) => `${Math.floor(n / 100)}.${String(n % 100).padStart(2, '0')}%`

/** Arial with the room of the font, so that lines are as long and as high before it is there as after it. */
function standIn(f: Face, room: Room, weight: number, heaviest: number): string {
  const bold = weight >= 600, look = (bold ? ' Bold' : '') + (f.italic ? ' Italic' : ''), short = look.replaceAll(' ', '')
  const size = partOf(room.width * 10_000, f.weight >= 600 ? 484 : 447)
  return `@font-face{font-family:"${f.family} fallback";src:local("Arial${look}"),local("Arial${short && '-' + short}MT"),local("Liberation Sans${look}");${wornFor(weight, heaviest, f.italic)};unicode-range:U+20-24F;size-adjust:${hundredths(size)};ascent-override:${hundredths(partOf(room.ascent * 100_000, size))};descent-override:${hundredths(partOf(-room.descent * 100_000, size))};line-gap-override:${hundredths(partOf(room.gap * 100_000, size))}}`
}

/** The browser loads the font when something on the page wears it. */
export function rules(f: Face): string[] {
  const all = [`@font-face{font-family:"${f.family}";src:url("${f.src}");${wornFor(f.weight, f.heaviest, f.italic)};font-display:swap}`]
  if (f.room && f.weight < 600) all.push(standIn(f, f.room, f.weight, Math.min(f.heaviest, 599)))
  if (f.room && f.heaviest >= 600) all.push(standIn(f, f.room, Math.max(f.weight, 600), f.heaviest))
  return all
}

// A server names itself without the scheme, as it does not know it.
const same = (rule: string) => rule.replace(/url\("https?:/, 'url("')
const known = new Set<string>()

/** One rule a line. What a server wrote into the page, or another app on it said, is there already. */
export function fonts(css: string) {
  for (const s of document.querySelectorAll('style[data-fonts]')) for (const r of s.textContent.split('\n')) known.add(same(r))
  const fresh = css.split('\n').filter(r => r && !known.has(same(r)))
  if (!fresh.length) return
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(fresh.join('\n'))
  document.adoptedStyleSheets.push(sheet)
  for (const r of fresh) known.add(same(r))
}
