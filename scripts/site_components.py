"""The pages of /docs/components, for scripts/site_docs.py: the texts of apps/verx-website/content/components, the code that runs on them, and tables of what can be set, made of the sources.

In a text, a fence with nothing in it is filled from apps/verx-website/components:
    blood live NAME            the function NAME runs there, with its own source below it
    blood play NAME CONTROLS   the same with controls beside it: "kind=Primary|Outline&row=8..64@40_px&label='Save&disabled&~settle:Motion", read by knobs.blood there

The head says what the page is about: `symbol`, the name in the reference; `options`, the structs, enums and functions whose fields are listed; `related`, other pages.
Which function a name stands for is in components/shown.blood, which `scripts/site_docs.py hub` writes.
"""
import glob
import os
import re

import site_docs as docs

ROOT = docs.ROOT
CODE = ROOT + '/apps/verx-website/components'
TEXTS = docs.CONTENT + '/components'
HUB = CODE + '/shown.blood'
GROUPS = ['Actions', 'Fields', 'Choices', 'Lists and tables', 'Navigation', 'Overlays', 'Feedback', 'Display', 'Large components']
FENCE = re.compile(r'^```blood (live|play) (\w+)(?: (\S+))?\n```$', re.M)
# Headings that every page has: nobody looks for them by name.
COMMON = {'Options', 'Related components', 'Keyboard and accessibility', 'Platform differences'}


class Code:
    """What stands at the top level of the files of the package: {name: (path, text, kind)}. All of them are one namespace."""

    def __init__(self):
        self.all = {}
        for path in sorted(glob.glob(CODE + '/*.blood')):
            if path.endswith(('_tests.blood', '/package.blood', '/shown.blood', '/knobs.blood')):
                continue
            with open(path, encoding='utf-8') as f:
                text = f.read()
            bare = docs.blanked(text)
            for m in re.finditer(r'^(?:pub )?(fn|const|struct|enum) (\w+)', bare, re.M):
                if m[1] == 'const':
                    # To the end of the line in which all its brackets are closed.
                    end = bare.index('\n', m.start())
                    while sum(bare[m.start():end].count(c) for c in '([{') > sum(bare[m.start():end].count(c) for c in ')]}'):
                        end = bare.index('\n', end + 1)
                else:
                    end = docs.closed(bare, docs.head_end(bare, m.start()) if m[1] == 'fn' else bare.index('{', m.start()))
                start = m.start()
                while text[:start].rstrip('\n') != text[:start][:-2] and (line := text[text.rfind('\n', 0, start - 1) + 1:start]).startswith('@'):
                    start -= len(line)
                self.all[m[2]] = (path, text[start:end], m[1])
            # What a type of ours does for a trait belongs to it.
            for m in re.finditer(r'^impl [\w.]+ for (\w+) \{', bare, re.M):
                own = self.all[m[1]]
                self.all[m[1]] = (own[0], own[1] + '\n' + text[m.start():docs.closed(bare, m.end() - 1)], own[2])

    def shown(self):
        return {n: t for n, (_, t, k) in self.all.items() if k == 'fn' and re.match(r'fn \w+\(mut u: ui\.Ui(, k: Knobs)?\) \{', t) and re.search(r'^fn ' + n + r'\b', t, re.M) and not n.endswith('_part')}

    def of(self, name, play):
        """The code of an example with all of ours that it uses. Of one with controls only what is in it: the rest is about the controls."""
        path, text, _ = self.all[name]
        if play:
            lines = text.split('\n')[1:-1]
            text = '\n'.join(l[4:] for l in lines)
        needs, todo = [], [text]
        while todo:
            for w in re.findall(r'(?<![\w.])\w+', docs.blanked(todo.pop())):
                if w in self.all and w != name and w not in needs:
                    needs.append(w)
                    todo.append(self.all[w][1])
        # A function that turns what a control says into a value is not for the reader: the value stands in its place.
        needs = [n for n in needs if not re.match(r'fn \w+\(k: Knobs\)', self.all[n][1])]
        order = [n for n in self.all if n in needs]
        return '\n\n'.join([*(self.all[n][1] for n in order if self.all[n][2] != 'fn'), *([text] if not play or not order else [text]), *(self.all[n][1] for n in order if self.all[n][2] == 'fn')])


def hub(code):
    """Which function a name on a page stands for."""
    out = ['/// Which function a name on a page of /docs/components stands for. Made by `scripts/site_docs.py hub`: do not edit.', 'namespace verx_website_components', '', 'pub fn show(name: str, k: Knobs, mut u: ui.Ui) {', '    match name {']
    shown = code.shown()
    out += [f'        "{n}" => {n}(mut u{", k" if ", k: Knobs)" in t.split(chr(10))[0] else ""})' for n, t in sorted(shown.items())]
    plays = sorted((n, c) for _, _, body in texts() for how, n, c in FENCE.findall(body) if how == 'play')
    return '\n'.join([*out, '        _ => ()', '    }', '}', '', '/// All of them.', f'pub const NAMES: [str; {len(shown)}] = [', *(f'    "{n}"' for n in sorted(shown)), ']',
                      '/// The controls that the page of an example gives it.', f'pub const PLAYS: [(str, str); {len(plays)}] = [', *(f'    ("{n}", "{c}")' for n, c in plays), ']', ''])


# -- What can be set -----------------------------------------------------------------------

def cell(text):
    return text.replace('|', '\\|')


def coded(text):
    return f'`{cell(text)}`' if text else ''


def listed(sig):
    """What is in the braces of a type, or in the brackets of a function: [(declaration, comment)]."""
    bare = docs.blanked(sig)
    at = bare.index('{')
    inner = sig[at + 1:docs.closed(bare, at) - 1]
    out, notes = [], []
    if '\n' not in inner.strip():
        return [(p, '') for p in docs.split_top(inner)]
    whole = ''
    for l in inner.split('\n'):
        l = l.strip()
        if l.startswith('///'):
            notes.append(l[3:].strip())
        elif l.startswith('//') or not l:
            continue
        else:
            whole = f'{whole} {l}'.strip()
            plain = docs.blanked(whole)
            if sum(plain.count(c) for c in '([{') > sum(plain.count(c) for c in ')]}'):
                continue
            for i, p in enumerate(docs.split_top(whole)):
                out.append((p, ' '.join(notes) if i == 0 else ''))
            whole, notes = '', []
    return out


def field(text):
    """`pub label: str = ""` as a name, a type and what it is by itself."""
    m = re.match(r'(?:pub )?(?:move )?((?:mut )?\w+): (.*)', text, re.S)
    bare, depth = docs.blanked(m[2]), 0
    for k in range(len(bare)):
        depth += (bare[k] in '([{') - (bare[k] in ')]}')
        if depth == 0 and bare.startswith(' = ', k):
            return m[1], m[2][:k], m[2][k + 3:]
    return m[1], m[2], ''


def options(name, symbols):
    """A table for a type or a function of the framework, from its source."""
    if name not in symbols:
        raise SystemExit(f'site_components: there is no public {name}')
    s = symbols[name]
    title = name.split('.', 1)[1]
    out = [f'### {title}', '']
    if s['doc']:
        out += [docs.told(s['doc'].split('\n\n')[0].split('```')[0].strip()), '']
    if s['kind'] == 'enum':
        rows = [(re.sub(r'\s+', ' ', p), c) for p, c in listed(s['sig'])]
        if any(c for _, c in rows):
            out += ['| Value | |', '| --- | --- |', *(f'| {coded("." + p)} | {cell(docs.told(c))} |' for p, c in rows)]
        else:
            out += ['Values: ' + ', '.join(coded('.' + p) for p, _ in rows) + '.']
    elif s['kind'] == 'struct':
        rows = [(*field(p), c) for p, c in listed(s['sig'])]
        out += ['| Field | Type | Default | |', '| --- | --- | --- | --- |', *(f'| {coded(n)} | {coded(t)} | {coded(d) or "required"} | {cell(docs.told(c))} |' for n, t, d, c in rows)]
    else:
        bare = docs.blanked(s['sig'])
        at = bare.index('(')
        end = docs.closed(bare, at)
        # The comma in `|mut ui.Ui, u64| -> ()` divides nothing.
        parts = []
        for p in docs.split_top(s['sig'][at + 1:end - 1]):
            if parts and parts[-1].count('|') % 2:
                parts[-1] += ', ' + p
            else:
                parts.append(p)
        rows = [field(p) for p in parts if p != 'mut u: ui.Ui']
        out += ['| Parameter | Type | Default |', '| --- | --- | --- |', *(f'| {coded(n)} | {coded(re.sub(chr(92) + "s+", " ", t))} | {coded(d) or "required"} |' for n, t, d in rows)]
        gives = re.match(r'\s*-> (.*)', s['sig'][end:], re.S)
        out += ['', f'Returns {coded(re.sub(chr(92) + "s+", " ", gives[1]).strip())}.' if gives else 'Returns nothing.']
    return '\n'.join([*out, ''])


# -- Pages ---------------------------------------------------------------------------------

def texts():
    """[(slug, head, body)] in the order of the sidebar."""
    all_ = [(os.path.basename(p)[:-3], *docs.head(p)) for p in glob.glob(TEXTS + '/*.md')]
    for slug, head, _ in all_:
        if head['group'] not in GROUPS:
            raise SystemExit(f'site_components: {slug}: there is no group {head["group"]}')
    return sorted(all_, key=lambda x: (GROUPS.index(x[1]['group']), int(x[1]['order']), x[0]))


def names(text):
    return [w.strip() for w in text.split(',') if w.strip()]


def with_code(slug, body, code):
    def filled(m):
        if m[2] not in code.all:
            raise SystemExit(f'site_components: {slug}: there is no example {m[2]} in {os.path.relpath(CODE, ROOT)}')
        return f'```blood:kit/{m[2]}{"?" + (m[3] or "") if m[1] == "play" else ""}\n{code.of(m[2], m[1] == "play")}\n```'
    return FENCE.sub(filled, body)


def pages(symbols, found):
    """{address: Markdown} and the groups of contents.json. `symbols`: {space.name: symbol with `at`}, the reference. What is to be found on them comes to `found`."""
    code, out, all_ = Code(), {}, texts()
    titles = {slug: head for slug, head, _ in all_}
    groups = [{'title': g, 'items': [{'slug': s, 'title': h['title'], 'about': h['description'], 'parts': []} for s, h, _ in all_ if h['group'] == g]} for g in GROUPS]
    for slug, head, body in all_:
        first = names(head['symbol'])
        for n in first:
            if n not in symbols:
                raise SystemExit(f'site_components: {slug}: there is no public {n}')
        lines = [f'# {head["title"]}', '', head['description'], '', ' · '.join([*(f'[`{n}`]({symbols[n]["at"]})' for n in first), docs.source(symbols[first[0]]['path'], symbols[first[0]]['line'])]), '', with_code(slug, body, code), '']
        lines += ['## Options', '', *(options(n, symbols) for n in names(head['options']))] if head.get('options') else []
        near = [s for s in names(head.get('related', '')) if s in titles]
        lines += ['## Related components', '', *(f'- [{titles[s]["title"]}](/docs/components/{s}) {titles[s]["description"]}' for s in near), ''] if near else []
        out[f'docs/components/{slug}'] = '\n'.join(lines)
        found.append(('component', head['title'], head['group'], f'/docs/components/{slug}', docs.first(head['description'], 110)))
        found += [('heading', text, head['title'], f'/docs/components/{slug}?at={at}', '') for level, text, at in docs.anchors(out[f'docs/components/{slug}']) if level == 2 and text not in COMMON]
    return out, [g for g in groups if g['items']]


def wrong():
    """What a page promises and the code does not keep."""
    code, all_, out, used = Code(), texts(), [], []
    known = {slug for slug, _, _ in all_}
    with open(HUB, encoding='utf-8') as f:
        if f.read() != hub(code):
            out.append('components/shown.blood is not as the code is: scripts/site_docs.py hub')
    for slug, head, body in all_:
        here = FENCE.findall(body)
        used += [n for _, n, _ in here]
        if len(here) != len(re.findall(r'^```blood (?:live|play)', body, re.M)):
            out.append(f'{slug}: a fence `blood live NAME` or `blood play NAME CONTROLS` has nothing in it')
        if len(here) < 2 or here[0][0] != 'play':
            out.append(f'{slug}: a page begins with an example that has controls, and has at least one more')
        for _, name, controls in here:
            text = code.all[name][1] if name in code.all else ''
            asked = set(re.findall(r'k\.(?:on|at|num|count)\("(\w+)"\)', text)) | set(re.findall(r'(?<![\w.])(\w+)\(k\)', text))
            # What begins with ~ is of the theme: no example asks for it.
            given = {re.match(r'\+?(\w+)', c)[1] for c in controls.split('&') if c and c[0] != '~'}
            if asked != given:
                out.append(f'{slug}: {name} asks for {sorted(asked)}, and the fence has {sorted(given)}')
            out += [f'{slug}: {name}: a line has more than {docs.WIDE} signs: {l.strip()}' for l in text.split('\n') if len(l) > docs.WIDE + 4]
        out += [f'{slug}: there is no page {s} to be related to' for s in names(head.get('related', '')) if s not in known]
        for must in ('## Keyboard and accessibility', '## Platform differences'):
            if must not in body:
                out.append(f'{slug}: it has no {must}')
    shown = code.shown()
    out += [f'the example {n}: {why}' for n in sorted({*shown, *used}) for why, bad in (('there is no such function of (mut u: ui.Ui)', n not in shown), ('no page shows it', n not in used), ('it is shown twice', used.count(n) > 1)) if bad]
    return out
