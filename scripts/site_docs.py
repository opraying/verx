#!/usr/bin/env python3
"""What /docs, /api, /blog and /changelog of the website say: the guides and posts of apps/verx-website/content, and a reference made of the sources.

    scripts/site_docs.py FOLDER         writes FOLDER/text: a page of Markdown for each, contents.json and search.txt. scripts/web.py pages verx-website does it
    scripts/site_docs.py examples       checks every example of the guides that says it is whole, with blood
    scripts/site_docs.py hub            writes apps/verx-website/components/shown.blood, which knows the examples of /docs/components: after one is added there
    scripts/site_docs.py check          the tests of this file, that no link of a page leads nowhere, and that every symbol is what blood says it is, for some of them

A fence `blood live NAME` in a guide has nothing in it: there runs apps/verx-website/pieces/NAME.blood, with its own source below it. A new one is named in pieces.blood there too.
The pages of /docs/components are made by scripts/site_components.py.

The reference is read from the sources: "///" and "pub". blood show knows the same, but takes minutes for the first symbol, and there are thousands.
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import textwrap

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONTENT = ROOT + '/apps/verx-website/content'
REPO = 'https://github.com/opraying/verx/blob/main'
SITE = 'https://verx.app'
KINDS = ('fn', 'struct', 'enum', 'service', 'layer', 'trait', 'const', 'type', 'bundle')

# What users of the framework reach for, in the order of the reference: a title, and the folders whose packages it has.
GROUPS = [
    ('Interface', ['ui/core', 'ui/kit', 'ui/nav', 'ui/pictures', 'ui/webgpu', 'ui/pdf', 'ui/rewind']),
    ('Large components', ['ui/parts/*']),
    ('Looks', ['ui/looks/*']),
    ('Foundations', ['core/*']),
    ('System services', ['caps/*']),
    ('Data', ['data/*']),
    ('fx', ['fx', 'fx_sys']),
    ('Servers', ['server/*', 'ui/html']),
    ('Graphics', ['graphics/*']),
    ('Guests', ['guest/*']),
    ('Testing', ['ui/testing/*']),
    ('Engine', ['ui/engine/*']),
    ('Vendored', ['vendor/auth/*', 'vendor/codecs/av1dec', 'vendor/codecs/vp8*', 'vendor/codecs/webp', 'vendor/pixelmatch']),
]
# Those that say nothing of themselves at the top of their package.blood.
ABOUT = {
    'emblem': 'The sign on the icon of the app, and what it says there.',
    'av1dec': 'Reads still pictures in AV1, in Blood alone.',
    'vp8dec': 'Reads still pictures in VP8, in Blood alone.',
    'vp8enc': 'Writes still pictures in VP8, in Blood alone.',
    'webp': 'Writes WebP files, in Blood alone.',
    'guest_vm': 'Runs an app that was compiled to WebAssembly: an interpreter for native apps.',
}
# A page of the reference with more than so many letters is divided: a page for each file, and one that lists them.
LONG = 30_000
SYSTEMS = [('apple', 'macOS, iOS, tvOS, watchOS and visionOS'), ('linux', 'Linux'), ('windows', 'Windows'), ('android', 'Android')]


# -- Reading Blood -------------------------------------------------------------------------

def blanked(text):
    """The same text with nothing in its strings and comments, so that a brace is a brace. Every place stays where it was."""
    out, i, n = list(text), 0, len(text)

    def blank(a, b):
        for k in range(a, b):
            if out[k] != '\n':
                out[k] = ' '
    while i < n:
        if text.startswith('//', i):
            end = text.find('\n', i)
            end = n if end < 0 else end
            blank(i, end)
            i = end
        elif text.startswith('"""', i):
            end = text.find('"""', i + 3)
            end = n if end < 0 else end + 3
            blank(i, end)
            i = end
        elif text[i] == '"':
            k = i + 1
            while k < n and text[k] not in '"\n':
                k += 2 if text[k] == '\\' else 1
            blank(i, min(k + 1, n))
            i = k + 1
        elif text[i] == "'" and (m := re.compile(r"'(\\.[^']*|[^'\\])'").match(text, i)):
            blank(i, m.end())
            i = m.end()
        else:
            i += 1
    return ''.join(out)


def closed(bare, at):
    """The place behind the bracket that closes the one at `at`."""
    depth = 0
    for k in range(at, len(bare)):
        if bare[k] in '([{':
            depth += 1
        elif bare[k] in ')]}':
            depth -= 1
            if depth == 0:
                return k + 1
    return len(bare)


def head_end(bare, at):
    """Where the head of a function or a layer ends and its body begins: the first brace that is not that of `needs`, `fails` or `from`."""
    k = at
    while k < len(bare):
        c = bare[k]
        if c in '([':
            k = closed(bare, k)
            continue
        if c == '{':
            if not re.search(r'\b(needs|fails|from)\s*$', bare[at:k]):
                return k
            k = closed(bare, k)
            continue
        if c == '\n' and not re.match(r'\s*(needs|fails|from|where|->|\{)', bare[k + 1:k + 200]):
            return k
        k += 1
    return k


def split_top(text, bare=None):
    """At its commas, but not within brackets."""
    bare = bare or blanked(text)
    out, depth, was = [], 0, 0
    for k, c in enumerate(bare):
        if c in '([{':
            depth += 1
        elif c in ')]}':
            depth -= 1
        elif c == '<' and re.match(r'<[A-Z\[(&|]', bare[k:k + 2]):
            depth += 1
        elif c == '>' and bare[k - 1] not in '-=' and depth:
            depth -= 1
        elif c == ',' and depth == 0:
            out.append(text[was:k])
            was = k + 1
    out.append(text[was:])
    return [p.strip() for p in out if p.strip()]


def shaped(sig):
    """A head as it is read best: in one line if it fits, and else with a line for each parameter."""
    sig = re.sub(r'\s+', ' ', sig).strip().replace('( ', '(').replace(' )', ')').replace(',)', ')')
    if len(sig) <= 92:
        return sig
    bare = blanked(sig)
    at = bare.find('(')
    if at < 0:
        return sig
    end = closed(bare, at)
    parts = split_top(sig[at + 1:end - 1])
    if len(parts) < 2:
        return sig
    return sig[:at + 1] + '\n' + ''.join(f'    {p},\n' for p in parts) + ')' + sig[end:]


def members(body, public):
    """The lines of the body of a type. `public`: only those with `pub`, and whether others were left out."""
    if '\n' not in body.strip():
        parts = split_top(body)
        kept = [p for p in parts if not public or p.startswith('pub ')]
        return [f'    {p}' for p in kept], len(kept) < len(parts)
    bare, out, docs, left, depth, keeps = blanked(body).split('\n'), [], [], False, 0, True
    for line, plain in zip(body.split('\n'), bare):
        if depth == 0:
            if not line.strip():
                continue
            if line.strip().startswith('//') or line.strip().startswith('@'):
                if not line.strip().startswith('//') or line.strip().startswith('///'):
                    docs.append(line)
                continue
            if public and not line.strip().startswith('pub '):
                # Several may be in one line.
                left, keeps, docs = True, False, []
            else:
                keeps, out, docs = True, out + docs, []
        if keeps:
            out.append(line.rstrip())
        depth += sum(plain.count(c) for c in '([{') - sum(plain.count(c) for c in ')]}')
    return out, left


def outer(lines):
    """Less of the indentation that all have."""
    n = min((len(l) - len(l.lstrip()) for l in lines if l.strip()), default=0)
    return ['    ' + l[n:] if l.strip() else '' for l in lines]


def symbols(path, text):
    """What a file has for others: a list of {kind, name, sig, doc, line}, and its namespace and what it says of itself."""
    bare, lines = blanked(text), text.split('\n')
    starts, at = [], 0
    for l in lines:
        starts.append(at)
        at += len(l) + 1
    space, about, docs, marks, out, i, plain = '', [], [], [], [], 0, []
    while i < len(lines):
        line = lines[i]
        if line.startswith('///'):
            docs.append(line[4:] if line.startswith('/// ') else line[3:])
        elif line.startswith('//') and not space:
            plain.append(line[2:].strip())
        elif m := re.match(r'namespace\s+([\w.]+)', line):
            space, about, docs = m[1], docs or plain, []
        elif line.startswith('@'):
            end = i
            if '(' in line:
                stop = closed(bare, starts[i] + line.index('('))
                while end + 1 < len(lines) and starts[end + 1] < stop:
                    end += 1
                rest = text[stop:starts[end] + len(lines[end])].strip()
                if rest.startswith('pub '):
                    # All in one line: the declaration begins behind it.
                    if m := re.match(DECLARED, rest):
                        lines[end] = rest
                        starts[end] = text.index(rest, stop)
                        marks.append(text[starts[i]:stop])
                        i = end
                        continue
            elif m := re.match(r'@\w+\s+(pub .*)', line):
                lines[i], starts[i] = m[1], starts[i] + m.start(1)
                continue
            marks.append('\n'.join(lines[i:end + 1]))
            i = end
        elif m := re.match(DECLARED, line):
            kind, name, begin = m['kind'], m['name'], starts[i]
            got = {'kind': kind, 'name': name, 'doc': '\n'.join(docs).strip(), 'line': i + 1, 'path': path}
            derives = [x for x in marks if x.startswith('@derive')]
            if kind in ('fn', 'layer'):
                end = head_end(bare, begin)
                got['sig'] = shaped(text[begin:end])
            elif kind in ('const', 'type'):
                end = head_end(bare, begin) if kind == 'const' and '{' not in bare[begin:starts[i] + len(line)] and '[' not in bare[begin:starts[i] + len(line)] else begin + len(line)
                value = re.sub(r'\s+', ' ', text[begin:end]).strip()
                got['sig'] = value if len(value) <= 140 and value.count('[') == value.count(']') and value.count('{') == value.count('}') else re.sub(r'\s+', ' ', re.split(r'\s=\s', value)[0])
            else:
                brace = bare.find('{', begin)
                eol = starts[i] + len(line)
                while bare[begin:brace].rstrip().endswith('needs'):
                    brace = bare.find('{', closed(bare, brace))
                if brace < 0 or (brace > eol and '(' not in line and not re.match(r'\s*$', bare[eol:brace])):
                    end, got['sig'] = eol, line.strip()
                else:
                    end = closed(bare, brace)
                    inner, left = members(text[brace + 1:end - 1], kind == 'struct')
                    if kind == 'trait':
                        inner = cut_bodies(inner)
                    head = re.sub(r'\s+', ' ', text[begin:brace]).strip()
                    if left:
                        inner = outer(inner) + ['    // and what is its own business']
                    else:
                        inner = outer(inner)
                    got['sig'] = f'{head} {{\n' + '\n'.join(inner) + '\n}' if inner else head
                    if not left and '\n' not in text[brace:end] and len(head) + end - brace < 92:
                        got['sig'] = f'{head} {text[brace:end]}'
            if derives:
                got['sig'] = '\n'.join(re.sub(r'\s+', ' ', d) for d in derives) + '\n' + got['sig']
            got['sig'] = rewrapped(got['sig'])
            out.append(got)
            docs, marks = [], []
            while i + 1 < len(lines) and starts[i + 1] < end:
                i += 1
        elif line.strip():
            docs, marks = [], []
        elif docs and not marks:
            # A comment with nothing below it.
            docs = []
        i += 1
    return space, '\n'.join(about).strip(), out


def rewrapped(sig, wide=92):
    """The comments in the body of a type, in lines that a page has room for."""
    out, run = [], []

    def end():
        if run:
            pad = re.match(r'\s*', run[0])[0]
            words = [l.strip()[3:].strip() for l in run]
            plain = all(w and not re.match(r'[-|*`]`?`?|\d+\.', w) for w in words) or len(words) == 1
            out.extend(textwrap.wrap(' '.join(words), wide, initial_indent=pad + '/// ', subsequent_indent=pad + '/// ', break_long_words=False, break_on_hyphens=False) if plain and any(len(l) > wide for l in run) else run)
            run.clear()
    for l in sig.split('\n'):
        if l.strip().startswith('///'):
            run.append(l)
        else:
            end()
            out.append(l)
    end()
    return '\n'.join(out)


DECLARED = r'pub (?:(?:linear|shareable|extern|sealed|inline|unsafe) )*(?P<kind>' + '|'.join(KINDS) + r')\s+(?P<name>[\w.]+)'


def cut_bodies(lines):
    """What a trait does when nobody says otherwise is not for the reference."""
    text = '\n'.join(lines)
    bare, out, at = blanked(text), '', 0
    for m in re.finditer(r'\bfn\b', bare):
        if m.start() < at:
            continue
        end = head_end(bare, m.start())
        if end < len(bare) and bare[end] == '{':
            out += text[at:end] + '{ … }'
            at = closed(bare, end)
    return (out + text[at:]).split('\n')


# -- Packages ------------------------------------------------------------------------------

def sources(folder):
    """The files of a package: not those of the packages below it, and no tests."""
    for at, folders, files in sorted(os.walk(ROOT + '/' + folder)):
        folders[:] = sorted(f for f in folders if not os.path.exists(f'{at}/{f}/package.blood'))
        for f in sorted(files):
            if f.endswith('.blood') and f != 'package.blood' and not f.endswith('_tests.blood') and f not in ('trial.blood', 'trials.blood'):
                yield os.path.relpath(f'{at}/{f}', ROOT)


def package(folder):
    with open(f'{ROOT}/{folder}/package.blood', encoding='utf-8') as f:
        text = f.read()
    name = re.search(r'Package\s*\{\s*name:\s*"([\w-]+)"', text)[1]
    about = '\n'.join(l[4:] if l.startswith('/// ') else l[3:] for l in text[:text.index('Package {')].split('\n') if l.startswith('///')).strip()
    # It begins with its own name, which the page has above it.
    about = re.sub(r'^`[\w.]+`(:|,| is|)\s*', '', about)
    about = ABOUT.get(name, about) if not about or about == name else about[:1].upper() + about[1:]
    caps = re.search(r'^\s*caps:\s*\[([^\]]*)\]', text, re.M)
    deps = text[re.search(r'^\s*deps:', text, re.M).start():] if re.search(r'^\s*deps:', text, re.M) else ''
    deps = deps[:closed(blanked(deps), deps.index('['))] if deps else ''
    spaces = {}
    for path in sources(folder):
        with open(f'{ROOT}/{path}', encoding='utf-8') as f:
            space, told, all_ = symbols(path, f.read())
        # What derived code calls is for nobody else.
        if all_ and not space.endswith('.internal'):
            spaces.setdefault(space or name, []).append((path, told, all_))
    return {'name': name, 'folder': folder, 'about': about, 'caps': [c.strip() for c in caps[1].split(',') if c.strip()] if caps else [], 'deps': re.findall(r'name:\s*"([\w-]+)"', deps), 'ffi': 'ffi:' in text, 'spaces': spaces}


def trials(name):
    return name.endswith('_trial') or name.startswith('verx_guest')


def grouped():
    """Every package of the reference under the title it stands under."""
    seen, out = set(), []
    for title, folders in GROUPS:
        all_ = []
        for g in folders:
            for path in sorted(glob.glob(f'{ROOT}/{g}/package.blood')):
                folder = os.path.relpath(os.path.dirname(path), ROOT)
                if folder in seen:
                    continue
                seen.add(folder)
                p = package(folder)
                if p['spaces'] and not trials(p['name']):
                    all_.append(p)
        out.append((title, all_))
    return out


# -- Pages ---------------------------------------------------------------------------------

def slug(text):
    """As `slug` in apps/verx-website/app/markdown_view.blood: the addresses of headings."""
    return re.sub(r'[^a-z0-9_]+', '-', text.lower()).strip('-')


def anchors(page):
    """What each heading below the first is called, how deep it is, and its address in the page."""
    used, code, out = {}, False, []
    for l in page.split('\n'):
        code ^= l.startswith('```')
        if not code and (m := re.match(r'(##+) (.+)', l)):
            text = re.sub(r'[`\\]', '', m[2])
            at = slug(text)
            used[at] = used.get(at, 0) + 1
            out.append((len(m[1]), text, at if used[at] == 1 else f'{at}-{used[at]}'))
    return out


def first(text, most=150):
    """The first sentence, without marks."""
    text = re.sub(r'\s+', ' ', text.split('\n\n')[0].split('```')[0]).strip()
    m = re.match(r'(.+?[.:!?])(\s|$)', text)
    text = (m[1] if m else text).rstrip(':.')
    text = re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', text).replace('`', '')
    return text if len(text) <= most else text[:most].rsplit(' ', 1)[0] + '…'


def told(doc):
    """A doc comment as Markdown: what looks like a mark outside of code is meant as it stands."""
    out, code = [], False
    for part in re.split(r'(```[\s\S]*?```|`[^`]*`)', doc):
        if m := re.fullmatch(r'`?(docs/\w+\.md)`?', part):
            out.append(source(m[1]))
            continue
        out.append(part if part.startswith('`') else re.sub(r'([<*])', r'\\\1', part))
    return ''.join(out)


def source(path, line=None):
    return f'[{path}{f":{line}" if line else ""}]({REPO}/{path}{f"#L{line}" if line else ""})'


def section_title(path):
    stem = os.path.basename(path)[:-6].replace('_', ' ')
    return stem[:1].upper() + stem[1:]


def listing(files):
    """The symbols of these files in the order of the page, as (how deep, title, symbol or words): methods with their type, and services before other types."""
    out = []
    for path, about, all_ in files:
        level = 3 if len(files) > 1 else 2
        if len(files) > 1:
            out.append((2, section_title(path), about))
        types = [s for s in all_ if s['kind'] in ('struct', 'enum', 'service', 'trait', 'type', 'bundle')]
        names = [s['name'] for s in types]

        def of(s):
            return s['name'].split('.')[0] if '.' in s['name'] else None
        for t in sorted(types, key=lambda s: s['kind'] not in ('service', 'trait')):
            out.append((level, t['name'], t))
            out += [(level + 1, s['name'], s) for s in all_ if of(s) == t['name']]
        # What this file adds to a type of another one.
        foreign = list(dict.fromkeys(of(s) for s in all_ if of(s) and of(s) not in names))
        for t in foreign:
            apart = len(foreign) + len(types) > 1
            if apart:
                out.append((level, f'More of {t}', ''))
            out += [(level + apart, s['name'], s) for s in all_ if of(s) == t]
        out += [(level, s['name'], s) for s in all_ if of(s) is None and s['kind'] in ('fn', 'layer')]
        consts = [s for s in all_ if of(s) is None and s['kind'] == 'const']
        bare = [s for s in consts if not s['doc']]
        # Those nobody says anything about are one list: a chapter for each of 400 is long and tells no more.
        if len(bare) > 2:
            consts = [s for s in consts if s['doc']]
        out += [(level, s['name'], s) for s in consts]
        if len(bare) > 2:
            out.append((level, 'Constants' if not consts else 'More constants', {**bare[0], 'kind': 'consts', 'sig': '\n'.join(s['sig'] for s in bare), 'all': bare}))
    return out


def body_of(files):
    out = []
    for level, title, s in listing(files):
        out += [f'{"#" * level} {title}', '']
        if isinstance(s, str):
            out += [told(s), ''] if s else []
            continue
        out += ['```blood', s['sig'], '```', '']
        out += [told(s['doc']), ''] if s['doc'] else []
        out += [source(s['path'], s['line']), '']
    return '\n'.join(out)


def reference(p, space, files, name, others, found, pages):
    """The pages of one namespace, and what is to be found on them. Answers with the parts it was divided into."""
    whole = space == p['name'] or len(p['spaces']) == 1
    about = p['about'] if whole else files[0][1] or f'A part of the package `{p["name"]}`.'
    out = [f'# {space}', '', told(about) or f'The package `{p["name"]}`.', '']
    caps = f', caps: [{", ".join(p["caps"])}]' if p['caps'] else ''
    out += ['```blood', '// package.blood', f'Dep {{ name: "{p["name"]}"{caps}{", allow_ffi: true" if p["ffi"] else ""} }}', '```', '', source(p['folder'] + '/package.blood'), '']
    near = [f'[{d}](/api/{others[d]})' for d in p['deps'] if d in others and others[d] != name]
    if near:
        out += ['Built on ' + ', '.join(near) + '.', '']
    top = '\n'.join(out)
    files = [(path, '' if a == about else a, all_) for path, a, all_ in files]
    text = body_of(files)
    parts = []
    if len(top) + len(text) > LONG and len(files) > 1:
        out = [top]
        for path, a, all_ in files:
            title = section_title(path)
            at = f'{name}-{slug(title)}'
            parts.append({'slug': at, 'title': title, 'about': first(a, 110)})
            page = f'# {title}\n\n{told(a) or f"What `{path}` has for others."}\n\nPart of [{space}](/api/{name}).\n\n{body_of([(path, "", all_)])}'
            pages[f'api/{at}'] = page
            seen(page, [s for _, _, s in listing([(path, '', all_)])], space, at, found)
            out += [f'## {title}', '', f'{told(a)}\n' if a else '', '| | |', '| --- | --- |']
            headings = anchors(page)
            for (_, name_, h), (_, _, s) in zip(headings, listing([(path, '', all_)])):
                if not isinstance(s, str):
                    words = f'{len(s["all"])} of them' if 'all' in s else told(first(s['doc'], 110)).replace('|', chr(92) + '|')
                    out.append(f'| [{name_}](/api/{at}?at={h}) | {words} |')
            out.append('')
        pages[f'api/{name}'] = '\n'.join(out).rstrip() + '\n'
    else:
        pages[f'api/{name}'] = (top + '\n' + text).rstrip() + '\n'
        seen(pages[f'api/{name}'], [s for _, _, s in listing(files)], space, name, found)
    return parts


def seen(page, all_, space, name, found):
    """Each symbol with the address of its heading."""
    headings = anchors(page)
    assert len(headings) == len(all_), name
    for (_, title, at), s in zip(headings, all_):
        if isinstance(s, str):
            continue
        for one in s.get('all', [s]):
            found.append((one['kind'], one['name'] if 'all' in s else title, space, f'/api/{name}?at={at}', first(one['doc'], 110)))


def hosts_page(found):
    out = ['# Hosts', '', 'What Verx is made of on each system. An app does not call these: its main program provides them, and the services of the reference are answered by them.', '',
           'Each folder below `hosts/` has the interface of one system, `ui`, and a real layer for each service that the system has.', '']
    names = {'apple': 'Apple', 'linux': 'Linux', 'windows': 'Windows', 'android': 'Android', 'web': 'Web'}
    count = 0
    for system, title in names.items():
        out += [f'## {title}', '', '| Package | What it does |', '| --- | --- |']
        for path in sorted(glob.glob(f'{ROOT}/hosts/{system}/*/package.blood')):
            p = package(os.path.relpath(os.path.dirname(path), ROOT))
            count += 1
            out.append(f'| [{p["name"]}]({REPO}/{p["folder"]}) | {told(first(p["about"], 200)).replace("|", chr(92) + "|")} |')
            found.append(('package', p['name'], f'hosts/{system}', f'/api/hosts?at={slug(title)}', first(p['about'], 110)))
        out.append('')
    return '\n'.join(out), count


def bindings_page():
    out = ['# Bindings', '', 'The interfaces of the systems as Blood types and functions. A generator for each system reads what its maker publishes and writes the packages, so names and types are those of the system.', '',
           '| System | Packages | Types | Functions | Read from |', '| --- | ---: | ---: | ---: | --- |']
    read = {'apple': 'the headers of Xcode’s SDK', 'linux': 'GObject introspection files', 'windows': 'Microsoft’s metadata', 'android': 'android.jar and the SDK’s sources'}
    all_ = {}
    for system, title in SYSTEMS:
        folders = sorted(os.path.dirname(p) for p in glob.glob(f'{ROOT}/bindings/{system}/**/package.blood', recursive=True))
        types = functions = 0
        rows = []
        for folder in folders:
            t = f = 0
            for path in glob.glob(folder + '/**/*.blood', recursive=True):
                with open(path, encoding='utf-8') as file:
                    text = file.read()
                t += len(re.findall(r'^pub (?:linear |shareable |extern )*(?:struct|enum|type|trait) ', text, re.M))
                f += len(re.findall(r'^pub fn ', text, re.M))
            types, functions = types + t, functions + f
            rows.append((os.path.relpath(folder, ROOT), t, f))
        all_[system] = rows
        out.append(f'| {title} | {len(folders):,} | {types:,} | {functions:,} | {read[system]} |')
    out += ['', 'These numbers were counted in the sources when this page was made.', '',
            '> [!NOTE]', '> Most apps never need a binding. Use one for what only one system has, in the folder of that system: `cmd/ios`, `cmd/windows` and so on.', '']
    for system, title in SYSTEMS:
        out += [f'## {title}', '', '| Package | Types | Functions |', '| --- | ---: | ---: |']
        out += [f'| [{at}]({REPO}/{at}) | {t:,} | {f:,} |' for at, t, f in sorted(all_[system], key=lambda r: -r[2])]
        out.append('')
    return '\n'.join(out)


PIECES = ROOT + '/apps/verx-website/pieces'
WIDE = 104


def piece(name):
    """The code of a piece that runs in a guide, as the reader sees it: its file without the lines about it and its namespace. What is shown is what runs, for there is only one."""
    path = f'{PIECES}/{name}.blood'
    if not os.path.exists(path):
        sys.exit(f'site_docs: there is no piece {name}: {os.path.relpath(path, ROOT)}')
    with open(path, encoding='utf-8') as f:
        text = f.read()
    m = re.match(r'(?:///.*\n)+namespace verx_website_pieces\.' + name + r'\n+', text)
    if not m or '```' in text:
        sys.exit(f'site_docs: {os.path.relpath(path, ROOT)}: a piece begins with a comment and `namespace verx_website_pieces.{name}`, and has no fence of Markdown in it')
    return text[m.end():].rstrip()


LIVE = re.compile(r'^```blood live (\w+)\n```$', re.M)


def with_pieces(text):
    """`blood live NAME` with its code, under the word that the app knows it by: `LIVE` in apps/verx-website/app/markdown_view.blood."""
    return LIVE.sub(lambda m: f'```blood:{m[1]}\n{piece(m[1])}\n```', text)


def pieces_wrong():
    """A piece that no guide shows, one that the app does not know, one that is shown twice: its state would be one for both."""
    with open(PIECES + '/pieces.blood', encoding='utf-8') as f:
        known = re.findall(r'"(\w+)"', re.search(r'const NAMES[^=]*= \[(.*?)\]', f.read(), re.S)[1])
    shown, out = [], []
    for path in sorted(p for p in glob.glob(CONTENT + '/*/*.md') if '/components/' not in p):
        text = head(path)[1]
        here = LIVE.findall(text)
        shown += here
        if len(here) != text.count('```blood live'):
            out.append(f'{path}: a fence `blood live NAME` has nothing in it: the code comes from the piece')
    # So much is seen without scrolling sideways.
    out += [f'the piece {n}: a line has more than {WIDE} signs: {l.strip()}' for n in sorted(set(shown)) for l in piece(n).split('\n') if len(l) > WIDE]
    files = [os.path.basename(p)[:-6] for p in glob.glob(PIECES + '/*.blood') if not p.endswith(('_tests.blood', '/pieces.blood', '/package.blood'))]
    out += [f'the piece {n}: {why}' for n in sorted({*known, *files, *shown}) for why, bad in (('NAMES in pieces.blood does not have it', n not in known), ('it has no file', n not in files), ('no guide shows it', n not in shown), ('it is shown twice', shown.count(n) > 1)) if bad]
    return out


def head(path):
    """The head of a file of content, and what is below it."""
    with open(path, encoding='utf-8') as f:
        text = f.read()
    m = re.match(r'---\n(.*?)\n---\n', text, re.S)
    if not m:
        sys.exit(f'site_docs: {path}: it has no head')
    return dict((k.strip(), v.strip()) for k, v in (l.split(':', 1) for l in m[1].split('\n') if l.strip())), text[m.end():].strip()


def minutes(text):
    return max(1, round(len(re.sub(r'```.*?```', '', text, flags=re.S).split()) / 220))


def contents():
    """All pages: {address: Markdown}, what contents.json says, and the lines of search.txt."""
    pages, found = {}, []
    guides, order = [], ['Start', 'Tutorial', 'Interface', 'Systems', 'Data and servers', 'Recipes', 'Shipping', 'Reference', 'Inside']
    read = [(os.path.basename(p)[:-3], *head(p)) for p in glob.glob(CONTENT + '/docs/*.md')]
    for c in sorted({h['category'] for _, h, _ in read}, key=lambda c: (order.index(c) if c in order else 99, c)):
        items = sorted((x for x in read if x[1]['category'] == c), key=lambda x: int(x[1]['order']))
        guides.append({'title': c, 'items': [{'slug': s, 'title': h['title'], 'about': h['description'], 'parts': []} for s, h, _ in items]})
        for s, h, body in items:
            pages[f'docs/{s}'] = f'# {h["title"]}\n\n{h["description"]}\n\n{with_pieces(re.sub(r"^```blood whole.*$", "```blood", body, flags=re.M))}\n'
            found.append(('guide', h['title'], c, f'/docs/{s}', first(h['description'], 110)))
            found += [('heading', text, h['title'], f'/docs/{s}?at={at}', '') for _, text, at in anchors(pages[f'docs/{s}'])]
    posts = {}
    for what in ('blog', 'changelog'):
        posts[what] = []
        for p in sorted(glob.glob(f'{CONTENT}/{what}/*.md'), key=lambda p: (head(p)[0]['date'], -int(head(p)[0].get('order', 0))), reverse=True):
            h, body = head(p)
            s = os.path.basename(p)[:-3]
            posts[what].append({'slug': s, 'title': h['title'], 'about': h['description'], 'date': h['date'], 'note': h.get('version') or f'{minutes(body)} min', 'topic': h.get('topic', ''), 'figure': h.get('figure', '')})
            pages[f'{what}/{s}'] = f'# {h["title"]}\n\n{h["description"]}\n\n{body}\n'
            found.append(('post' if what == 'blog' else 'release', h['title'], h['date'], f'/{what}/{s}', first(h['description'], 110)))
    groups, api, count = grouped(), [], 0
    # A package of several namespaces has a page for each. Two packages may share one, as fx and fx_sys do.
    names, others = {}, {}
    for _, all_ in groups:
        for p in all_:
            for space in p['spaces']:
                name = space.replace('.', '-')
                names[p['name'], space] = f'{p["name"]}-{space.split(".", 1)[-1]}'.replace('.', '-') if name in names.values() else name
            others[p['name']] = names.get((p['name'], p['name'])) or (names[p['name'], next(iter(p['spaces']))] if len(p['spaces']) == 1 else p['name'])
    for title, all_ in groups:
        items = []
        for p in all_:
            several = len(p['spaces']) > 1
            if several and p['name'] not in p['spaces']:
                rows = [f'| [{space}](/api/{names[p["name"], space]}) | {told(first(f[0][1], 110))} |' for space, f in sorted(p['spaces'].items())]
                pages[f'api/{p["name"]}'] = '\n'.join([f'# {p["name"]}', '', told(p['about']), '', '```blood', '// package.blood', f'Dep {{ name: "{p["name"]}" }}', '```', '', '## Namespaces', '', '| | |', '| --- | --- |', *rows, ''])
                items.append({'slug': p['name'], 'title': p['name'], 'about': first(p['about'], 110), 'parts': []})
                found.append(('package', p['name'], title, f'/api/{p["name"]}', first(p['about'], 110)))
            for space, files in sorted(p['spaces'].items()):
                name = names[p['name'], space]
                parts = reference(p, space, files, name, others, found, pages)
                about = p['about'] if not several or space == p['name'] else files[0][1] or next((s['doc'] for s in files[0][2] if s['doc']), '')
                shown = space if name == space.replace('.', '-') else f'{space} ({p["name"]})'
                items.append({'slug': name, 'title': shown, 'about': first(about, 110), 'parts': parts})
                found.append(('package', shown, title, f'/api/{name}', first(about, 110)))
                count += sum(len(all_) for _, _, all_ in files)
        api.append({'title': title, 'items': items})
    # Where each public name is described, for the pages of the components.
    places = {f'{space}.{title}': at for _, title, space, at, _ in found if at.startswith('/api/') and '?at=' in at}
    symbols_ = {f'{space}.{s["name"]}': {**s, 'at': places.get(f'{space}.{s["name"]}', '/api')} for _, all_ in groups for p in all_ for space, files in p['spaces'].items() for _, _, l in files for s in l}
    import site_components
    kit, components = site_components.pages(symbols_, found)
    pages.update(kit)
    pages['api/hosts'], hosts = hosts_page(found)
    pages['api/bindings'] = bindings_page()
    api.append({'title': 'Systems', 'items': [{'slug': 'hosts', 'title': 'Hosts', 'parts': [], 'about': f'The {hosts} packages that answer the services on each system'}, {'slug': 'bindings', 'title': 'Bindings', 'parts': [], 'about': 'The interfaces of Apple’s systems, Linux, Windows and Android'}]})
    return pages, {'guides': guides, 'components': components, 'api': api, 'blog': posts['blog'], 'changelog': posts['changelog'], 'symbols': count}, found


def sources_of(said):
    """What each page is made of, as folders and files from the root: {address: path}."""
    out = {f'/docs/{e["slug"]}': f'apps/verx-website/content/docs/{e["slug"]}.md' for g in said['guides'] for e in g['items']}
    out |= {f'/docs/components/{e["slug"]}': f'apps/verx-website/content/components/{e["slug"]}.md' for g in said['components'] for e in g['items']}
    out |= {f'/{what}/{p["slug"]}': f'apps/verx-website/content/{what}/{p["slug"]}.md' for what in ('blog', 'changelog') for p in said[what]}
    folders = {}
    for _, all_ in grouped():
        for p in all_:
            folders[p['name']] = p['folder']
            folders |= {space: p['folder'] for space in p['spaces']}
    for g in said['api']:
        for e in g['items']:
            if folder := folders.get(e['title'].split(' ')[0]):
                out |= {f'/api/{x["slug"]}': folder for x in [e, *e['parts']]}
    return out


def changed(said):
    """When the content of each page last changed, as its history has it: {address: day}. Empty without a history, and a page without one has none: no day is better than a wrong one."""
    paths = sources_of(said)
    log = subprocess.run(['git', 'log', '--no-renames', '--name-only', '--format=%x00%cs', '--', *sorted(set(paths.values()))], cwd=ROOT, capture_output=True, text=True)
    days = {}
    for commit in log.stdout.split('\0')[1:]:
        day, *files = commit.split('\n')
        for f in files:
            # The newest comes first. What is below the folder of a package counts for that package only.
            for at in ([f] if f.endswith('.md') else [f.rpartition('/')[0]]):
                days.setdefault(at, day)
    return {address: days[path] for address, path in paths.items() if path in days}


ABOUT_VERX = 'Verx is an open-source framework for apps on macOS, iOS, Android, Windows, Linux and the web. The interface is written once in Blood, a compiled language, and is made of native views on each system.'


def for_models(pages, said):
    """llms.txt, as llmstxt.org has it: what there is to read, as Markdown. And llms-full.txt: all guides in one."""
    def line(place, e):
        return f'- [{e["title"]}]({SITE}/text/{place}/{e["slug"]}.md): {e["about"]}'
    out = ['# Verx', '', f'> {ABOUT_VERX}', '', f'Every link leads to a page of {SITE} as Markdown. All guides in one file: {SITE}/llms-full.txt', '']
    for g in said['guides']:
        out += [f'## {g["title"]}', '', *(line('docs', e) for e in g['items']), '']
    out += ['## Components', '', *(line('docs/components', e) for g in said['components'] for e in g['items']), '']
    for what, title in (('changelog', 'Changelog'), ('blog', 'Blog')):
        out += [f'## {title}', '', *(line(what, p) for p in said[what]), '']
    out += ['## Optional', '', *(line('api', e) for g in said['api'] for e in g['items']), '']
    guides = [pages[f'docs/{e["slug"]}'].strip() for g in said['guides'] for e in g['items']]
    return '\n'.join(out), f'{ABOUT_VERX}\n\n' + '\n\n---\n\n'.join(guides) + '\n'


def whole_links(text):
    """The reader of Markdown takes only whole addresses, and the app takes its own from them again. So the file is good elsewhere too."""
    return re.sub(r'\]\((/[^)]*)\)', lambda m: f']({SITE}{m[1]})', text)


def written(out):
    pages, said, found = contents()
    for name in glob.glob(f'{out}/text/**/*.md', recursive=True):
        os.remove(name)
    for name, text in pages.items():
        text = whole_links(text)
        path = f'{out}/text/{name}.md'
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
    with open(f'{out}/text/contents.json', 'w', encoding='utf-8') as f:
        json.dump(said, f, ensure_ascii=False, separators=(',', ':'))
    with open(f'{out}/text/search.txt', 'w', encoding='utf-8') as f:
        f.write('\n'.join('\t'.join(re.sub(r'\s+', ' ', x) for x in row) for row in found))
    with open(f'{out}/text/changed.txt', 'w', encoding='utf-8') as f:
        f.write(''.join(f'{address}\t{day}\n' for address, day in sorted(changed(said).items())))
    for name, text in zip(('llms.txt', 'llms-full.txt'), for_models(pages, said)):
        with open(f'{out}/{name}', 'w', encoding='utf-8') as f:
            f.write(whole_links(text))
    print(f'site_docs: {len(pages)} pages, {said["symbols"]} symbols, {len(found)} things to find')


# -- Whether it is true --------------------------------------------------------------------

def wholes():
    """The examples that say they are whole: {(guide, namespace): [code]}. Those of one guide with one namespace are one package."""
    out = {}
    for path in sorted(glob.glob(CONTENT + '/*/*.md')):
        for code in re.findall(r'^```blood whole\n(.*?)^```', head(path)[1] + '\n', re.S | re.M):
            space = re.match(r'(?:///?.*\n)*namespace (\w+)', code)
            if not space:
                sys.exit(f'site_docs: {path}: an example that is whole begins with its namespace')
            out.setdefault((os.path.basename(path)[:-3], space[1]), []).append(code)
    return out


def examples(words):
    """In the workspace of scripts/near.py, which has no bindings: there a check takes seconds. An example for one system alone cannot be whole."""
    import near
    every = near.packages()
    places = near.light(every)
    near.sync(sorted(places.values()))
    folder = near.COPY + '/site_examples'
    shutil.rmtree(folder, ignore_errors=True)
    given = 'caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler]'
    names = []
    for (guide, space), codes in wholes().items():
        if words and guide not in words:
            continue
        name = f'{guide.replace("-", "_")}_{space}'
        deps = sorted({w for code in codes for w in re.findall(r'(?<![\w.])([a-z]\w*)\.', blanked(code)) if w in places} | ({'http', 'sql'} & {w for code in codes for w in re.findall(r'(?<![\w.])([a-z]\w*)[."]', code)}))
        os.makedirs(f'{folder}/{name}')
        with open(f'{folder}/{name}/package.blood', 'w', encoding='utf-8') as f:
            f.write('Package {\n    name: "%s"\n    version: "0.1.0"\n    %s\n    ffi: Ffi { symbols: [] }\n    deps: [\n%s    ]\n}\n' % (name, given, ''.join('        Dep { name: "%s"%s, %s }\n' % (d, ', source: .Blood' if d in ('http', 'sql') else ', allow_ffi: true' if d == 'database_sqlite' else '', given) for d in deps)))
        for n, code in enumerate(codes):
            with open(f'{folder}/{name}/part{n}{"_tests" if re.search(r"^test ", code, re.M) else ""}.blood', 'w', encoding='utf-8') as f:
                f.write(code)
        names.append(f'site_examples/{name}')
    path = near.COPY + '/workspace.blood'
    with open(path, encoding='utf-8') as f:
        text = f.read()
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text.replace('members: [', 'members: [' + ''.join(f'"{n}", ' for n in names), 1))
    print(f'site_docs: {len(names)} examples', flush=True)
    return subprocess.run(['blood', '--no-color', 'check', *names], cwd=near.COPY).returncode or subprocess.run(['blood', '--no-color', 'test', *names], cwd=near.COPY).returncode


def lost(pages):
    """The links of our own pages that lead nowhere, and what a table of the search names that is not there."""
    own = {'/' + name: {at for _, _, at in anchors(text)} for name, text in pages.items()}
    known = {'/', '/docs', '/docs/components', '/api', '/blog', '/changelog', '/features', '/pricing', '/about', '/resources', '/studio-cloud', *own}
    out = []
    for name, text in pages.items():
        for to in re.findall(r'\]\((/[^)\s]*)\)', text):
            place, _, at = to.partition('?at=')
            if place not in known or at and at not in own.get(place, ()):
                out.append(f'{name}: {to}')
    return out


SAMPLE = '''/// A box for tests.
/// Two lines.
namespace box

/// Not public.
fn hidden() {}

@derive(Eq)
pub struct Box {
    /// How wide: "{" is no brace.
    pub wide: f64 = 0.0
    secret: u64
}

/// Opens it.
///
/// ''' + '```' + '''blood
/// Box.open(b)
/// ''' + '```' + '''
pub fn Box.open(mut b: Box, how: |str| -> (), name: str = "}") -> bool needs { std.sys.Fs } fails { Shut } { b.wide > 0.0 }

pub shareable service Boxes {
    fn all() -> Vec<Box>
}
@derive(Copy) pub enum Side { Left, Right }
pub layer Boxes.None: Boxes { fn all() -> Vec<Box> { [] } }
pub const MOST: u64 = 3
'''


def sample():
    """What the parser makes of a file that has a little of everything."""
    space, about, got = symbols('box/box.blood', SAMPLE)
    by = {s['name']: s for s in got}
    assert (space, about) == ('box', 'A box for tests.\nTwo lines.')
    assert [(s['kind'], s['name'], s['line']) for s in got] == [('struct', 'Box', 9), ('fn', 'Box.open', 20), ('service', 'Boxes', 22), ('enum', 'Side', 25), ('layer', 'Boxes.None', 26), ('const', 'MOST', 27)], got
    assert by['Box.open']['sig'] == 'pub fn Box.open(\n    mut b: Box,\n    how: |str| -> (),\n    name: str = "}",\n) -> bool needs { std.sys.Fs } fails { Shut }', by['Box.open']['sig']
    assert by['Box.open']['doc'].startswith('Opens it.') and 'Box.open(b)' in by['Box.open']['doc']
    assert 'secret' not in by['Box']['sig'] and 'its own business' in by['Box']['sig'] and '@derive(Eq)' in by['Box']['sig']
    assert by['Boxes.None']['sig'] == 'pub layer Boxes.None: Boxes'
    page = '# box\n\n## Box\n\n```\n## not one\n```\n\n### Box.open\n\n## Box\n'
    assert anchors(page) == [(2, 'Box', 'box'), (3, 'Box.open', 'box-open'), (2, 'Box', 'box-2')]


def sample_consts():
    """Constants without a word are one chapter, and each of them is found there."""
    _, _, got = symbols('box/n.blood', 'namespace box\n\n/// Told.\npub const A: u64 = 1\npub const B: u64 = 2\npub const C: u64 = 3\npub const D: u64 = 4\n')
    files, found = [('box/n.blood', '', got)], []
    page = '# box\n\n' + body_of(files)
    assert [t for _, t, _ in anchors(page)] == ['A', 'More constants'] and page.count('```blood') == 2, page
    seen(page, [s for _, _, s in listing(files)], 'box', 'box', found)
    assert [(f[1], f[3]) for f in found] == [('A', '/api/box?at=a')] + [(x, '/api/box?at=more-constants') for x in 'BCD'], found


def bare_sig(sig):
    return re.sub(r'\s|,(?=\s*[)\]}])|@derive\([^)]*\)|^pub |///.*', '', sig, flags=re.M)


def told_by_blood(names):
    """The functions of these names, as blood shows them, against ours: what differs. Slow at first: blood reads the whole workspace."""
    _, found = {}, {}
    for _, all_ in grouped():
        for p in all_:
            for space, files in p['spaces'].items():
                for _, _, some in files:
                    for s in some:
                        found[f'{space}.{s["name"]}'] = s
    wrong = []
    for name in names:
        said = subprocess.run(['blood', 'show', '--sig', '--json', name], cwd=ROOT, capture_output=True, text=True)
        ours = bare_sig(found[name]['sig'])
        if ours not in bare_sig(re.sub(r'\\n', '\n', said.stdout).replace('\\"', '"')):
            wrong.append(f'{name}\n  blood: {said.stdout.strip()[:400]}{said.stderr.strip()[:200]}\n  here:  {found[name]["sig"][:300]}')
    return wrong


SOME = ['ui_nav.show_with', 'ui_kit.copy_button', 'ui_site.write_done', 'routes.Nav.go', 'fx.store.shelf', 'ui.Ui.linked_text']


def check():
    sample()
    sample_consts()
    import site_components
    pages, said, found = contents()
    wrong = [f'leads nowhere: {x}' for x in lost(pages)] + pieces_wrong() + site_components.wrong()
    own = {name: {at for _, _, at in anchors(text)} for name, text in pages.items()}
    for kind, title, _, at, _ in found:
        place, _, place_in = at[1:].partition('?at=')
        if place not in own or place_in and place_in not in own[place]:
            wrong.append(f'the search leads nowhere: {title}: {at}')
    files = [name.replace('/', '-') for name in pages]
    wrong += [f'two pages have one file: {name}' for name in {f for f in files if files.count(f) > 1}]
    wrong += [f'llms.txt leads nowhere: {to}' for to in re.findall(r'\]\(' + SITE + r'/text/([^)]*)\.md\)', for_models(pages, said)[0]) if to not in pages]
    wrong += [f'nobody knows what the page is made of: {at}' for at, path in sources_of(said).items() if not os.path.exists(f'{ROOT}/{path}')]
    wrong += told_by_blood(SOME)
    print('\n'.join(wrong) or f'site_docs: {len(pages)} pages, and nothing leads nowhere')
    return 1 if wrong else 0


if __name__ == '__main__':
    # What it is called here is its own name for site_components.
    sys.modules['site_docs'] = sys.modules['__main__']
    if sys.argv[1:] == ['hub']:
        import site_components
        with open(site_components.HUB, 'w', encoding='utf-8') as hub:
            hub.write(site_components.hub(site_components.Code()))
        sys.exit()
    if sys.argv[1:] == ['check']:
        sys.exit(check())
    if sys.argv[1:2] == ['examples']:
        sys.exit(examples(sys.argv[2:]))
    if len(sys.argv) != 2 or sys.argv[1].startswith('-'):
        sys.exit(__doc__)
    written(sys.argv[1])