#!/usr/bin/env python3
"""Apps in a browser.

    scripts/web.py build APP            the guest in cmd/web, or else in cmd/guest, of an app in apps/ or e2e/, what the page needs of ours, and index.html: .scratch/web/APP
    scripts/web.py serve APP [--port N] the same, and shows it on this machine only; by its own server if cmd/server writes pages
    scripts/web.py pages APP            all its pages as html beside that, written by cmd/pages: a browser shows them before the app is there. With --first divided, see docs/WEB_SIZE.md
    scripts/web.py types PACKAGE        writes kinds.gen.ts of a package that makes a control for the browser, by its main: docs/WEB_CONTROLS.md
    scripts/web.py scripts              writes hosts/web/ui/built: the three scripts of every app, for who packs one without bun
    scripts/web.py test [--half with]   uses the gallery, stories, e2e/web and e2e/own_controls in a Chrome without a window; the other half,
                                        --half without, does so where it lacks what not every browser has
    scripts/web.py engines [WHICH]      uses the website and the gallery in WebKit and Firefox, or in one of them. It needs Playwright, which nothing else here does:
                                        PLAYWRIGHT names the folder that it is installed in, or else .scratch/engines. --built takes what lies in .scratch/web
    scripts/web.py work                 work that says something before it is done, in the thread for it but in node: e2e/telling
    scripts/web.py following            the same with lines to a server, in a Chrome without a window
    scripts/web.py check                that gen/web writes what is there, the TypeScript, and our packages for the web

Needs what scripts/pack.py needs for guests, and bun; check needs tsc 7.
"""
import argparse
import functools
import glob
import gzip
import hashlib
import http.server
import json
import os
import shutil
import subprocess
import sys
import threading
import time

import pack
import places

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOST = ROOT + '/hosts/web/ui'
PAGE = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>%s</title>
<link rel="icon" href="data:,">
%s<div id="app"></div>
<script type="module" src="%s" data-app="app.wasm" data-marks='%s'></script>
</html>
"""


def part(app, what):
    """The folder cmd/WHAT of an app from the root, or none if it has no such."""
    at = f'{places.app(ROOT, app)}/cmd/{what}'
    return at if os.path.exists(f'{ROOT}/{at}/package.blood') else None


def package_of(app, what):
    at = part(app, what)
    if not at:
        raise pack.Wrong(f'{app} has no cmd/{what}')
    return places.name_of(f'{ROOT}/{at}')


def writes_pages(app):
    """Whether its server writes its pages, with ui_server. Another, as that of errands, only answers what an app asks."""
    at = part(app, 'server')
    if not at:
        return False
    with open(f'{ROOT}/{at}/package.blood', encoding='utf-8') as f:
        return 'name: "ui_server"' in f.read()


def run(*words):
    if subprocess.run(words, cwd=ROOT).returncode:
        raise pack.Wrong('failed: ' + ' '.join(words))


def summed(packages, package):
    """All that goes into a package, as one number."""
    sum_ = hashlib.sha256()
    for path in [ROOT + '/workspace.blood', ROOT + '/package.lock', __file__, pack.__file__, pack.guest_pack.__file__, pack.guest_pack.TABLE]:
        with open(path, 'rb') as f:
            sum_.update(f.read())
    for name in sorted(packages.ways(package)):
        for path, text in sorted(packages.sources(name)):
            if not path.endswith('_tests.blood'):
                sum_.update(f'{name}\0{os.path.basename(path)}\0{text}\0'.encode())
    return sum_.hexdigest()


def made(packages, package):
    """The Wasm of a guest, and whether it had to be compiled: only if something that goes into it is not as it was."""
    work = f'{ROOT}/.scratch/web/work'
    sum_ = summed(packages, package)
    kept, said = f'{work}/{package}.made.wasm', f'{work}/{package}.sum'
    if os.path.exists(kept) and os.path.exists(said) and open(said).read() == sum_:
        with open(kept, 'rb') as f:
            return f.read(), False
    data = pack.make_guest(packages, package, work, small=True)[0]
    with open(kept, 'wb') as f:
        f.write(data)
    with open(said, 'w') as f:
        f.write(sum_)
    return data, True


def build(app, first=(), release=False):
    """`first`: addresses of the app. What runs until one of these pages stands is loaded before the rest of the Wasm: see scripts/web/split.mjs."""
    out = f'{ROOT}/.scratch/web/{app}'
    os.makedirs(out, exist_ok=True)
    # First: it also writes the package with their names.
    pictures(app, out + '/assets')
    packages = pack.Packages(ROOT)
    for package, name in ((package_of(app, 'web' if part(app, 'web') else 'guest'), 'app.wasm'), ('web_kit', 'web_kit.wasm')):
        data, fresh = made(packages, package)
        with open(f'{out}/{name}', 'wb') as f:
            f.write(data)
        print(f'{name}: {len(data) / 1024:.0f} KB, {len(gzip.compress(data)) / 1024:.0f} KB on the way{"" if fresh else ", as it was"}', flush=True)
    bundle(out, app)
    front(out, app, {}, False)
    shutil.rmtree(out + '/f', ignore_errors=True)
    for old in glob.glob(out + '/app.*.wasm*') + glob.glob(out + '/web_kit.*.wasm*') + glob.glob(out + '/parts.json'):
        os.remove(old)
    if first:
        if app in TEXTS:
            # Its pages ask for them.
            run(sys.executable, '-B', TEXTS[app], out)
        run('node', 'scripts/web/split.mjs', out, f'{ROOT}/.scratch/web/test', server_of(app) if writes_pages(app) else '-', *first)
    else:
        run('node', 'scripts/web/split.mjs', out, '-', '-')
    # Only now they are as they stay. The page says of each file what is in it, and to the script for the pages of others f/marks.json does.
    marks = {name: mark(f'{out}/{name}') for name in ('app.wasm', 'web_kit.wasm', 'work.js')}
    # A server gives a file under a mark only if that is in it. A host of plain files cannot: there each lies in a folder of its own.
    apart = not part(app, 'server')
    front(out, app, marks, apart)
    marks['ui_web.js'] = mark(out + '/ui_web.js')
    if apart:
        put_apart(out, marks)
    say(out, marks, apart, writes_pages(app))
    packed(out, 11 if release else 9)
    return out


def pictures(app, out):
    """The pictures of the app and the list of them, as verx puts them into other apps. One without any has an empty list, so that no page asks for what is not there."""
    config = f'{ROOT}/{places.app(ROOT, app)}/verx.jsonc'
    if os.path.exists(config):
        with open(config, encoding='utf-8') as f:
            if '"resources"' in f.read():
                run(places.verx(ROOT), 'assets', '-C', os.path.dirname(config), '-o', out)
                return
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out)
    with open(out + '/assets.json', 'w') as f:
        f.write('{"format":1,"files":[]}\n')


def packed(out, quality=9):
    """Beside each file what goes over the line in its place: ui_server sends that. No library of Python packs as brotli does, and the tests need node anyway."""
    run('node', '-e', """
        const { brotliCompressSync, gzipSync, constants: c } = require('node:zlib'), fs = require('node:fs')
        const [quality, ...paths] = process.argv.slice(1)
        for (const path of paths) {
          const all = fs.readFileSync(path)
          // 11 is the best: a ninth less than 9, and thirty times as slow. So it is for a release.
          fs.writeFileSync(path + '.br', brotliCompressSync(all, { params: { [c.BROTLI_PARAM_QUALITY]: Number(quality), [c.BROTLI_PARAM_LGWIN]: 22, [c.BROTLI_PARAM_SIZE_HINT]: all.length } }))
          fs.writeFileSync(path + '.gz', gzipSync(all, { level: 9 }))
        }""", str(quality), *glob.glob(out + '/*.wasm'), *(p for p in glob.glob(glob.escape(out) + '/assets/**/*', recursive=True) if p.endswith(('.ttf', '.otf'))), *(f'{out}/{name}' for name in ('ui_web.js', 'blood_app.js', 'work.js')))


def weighed(out):
    """KB over the line, packed as brotli does: what each page needs before it goes, and all that an app may load."""
    def of(*names):
        return sum(os.path.getsize(f'{out}/{name}.br') for name in names) / 1024
    parts = [os.path.basename(p) for p in glob.glob(glob.escape(out) + '/*.wasm')]
    first = ['app.wasm', 'ui_web.js'] if begins_alone(out) else ['app.wasm', 'web_kit.wasm', 'ui_web.js']
    return of(*first), of('ui_web.js', 'work.js', *parts)


def too_heavy(app, out):
    """What is larger than scripts/web/sizes.tsv allows. Whoever makes something larger on purpose writes the new number there."""
    with open(ROOT + '/scripts/web/sizes.tsv', encoding='utf-8') as f:
        rows = [line.rstrip('\n').split('\t') for line in f if line.strip() and not line.startswith('#')]
    most = next(([int(n) for n in row[1:]] for row in rows if row[0] == app), None)
    if most is None:
        return [f'{app}: scripts/web/sizes.tsv does not say how large it may be']
    now = weighed(out)
    print(f'{app}: {now[0]:.0f} KB before a page goes (at most {most[0]}), {now[1]:.0f} KB in all (at most {most[1]})', flush=True)
    return [f'{app}: {what}: {n:.0f} KB, and scripts/web/sizes.tsv allows {m}' for what, n, m in zip(('before a page goes', 'in all'), now, most) if n > m]


# What writes the texts that an app's pages are made of.
TEXTS = {'verx-website': 'scripts/site_docs.py'}
# By which pages an app is divided when `pages APP --first` names none: one of each kind that somebody opens directly, and each guide that has a piece running in it. The pages of components
# have one file for each of their groups. A page that is not named takes the file of the first one that is like it, so those that stand for all others of a kind come before the rest of it, with
# each thing in them that only some have. `divided` says which pages lack something.
FIRST = {'verx-website': lambda: ['/', '/features', '/resources', '/studio-cloud', '/pricing', '/about', '/blog', '/blog/corners-that-fit,/blog/bindings-are-generated,/blog/one-loop-written-twice,' + of_changelog(), '/docs', '/docs/ios,/docs/packaging,/docs/web,/docs/troubleshooting,/docs/coming-from-swiftui,/docs/coming-from-react,/docs/project-structure,/docs/tutorial-storage', '/api', '/api/ui_kit,/api/ui,/api/ui_motion,/api/colors,/api/colors-blend,/api/fx-schema,/api/fx-history,/api/markdown,/api/reactive,/api/tailwind,/api/ui_host,/api/webgpu-types', *(f'/docs/{g}' for g in ('getting-started', 'app-model', 'layout', 'components', 'using-components', 'themes', 'motion', 'input', 'navigation', 'gpu', 'data')), *of_components()]}


def of_changelog():
    """The list and every version: each may show something that no earlier one did."""
    return ','.join(['/changelog', *(f'/changelog/{n[:-3]}' for n in sorted(os.listdir(f'{ROOT}/apps/verx-website/content/changelog')))])


def of_components():
    """`/docs/components/a,/docs/components/b` for each `group:` in the heads of those pages."""
    folder, groups = f'{ROOT}/apps/verx-website/content/components', {}
    for name in sorted(os.listdir(folder)):
        with open(f'{folder}/{name}', encoding='utf-8') as f:
            group = next(line for line in f if line.startswith('group:'))
        groups.setdefault(group, []).append(f'/docs/components/{name[:-3]}')
    return [','.join(g) for g in groups.values()]


def pages(app, out):
    """Its pages as html beside it, and their names."""
    for old in glob.glob(glob.escape(out) + '/**/*.html', recursive=True):
        if os.path.relpath(old, out) != 'index.html':
            os.remove(old)
    # The answers that pages carry beside them: ui_site.write_done.
    shutil.rmtree(out + '/said', ignore_errors=True)
    os.makedirs(out + '/said')
    if app in TEXTS:
        run(sys.executable, '-B', TEXTS[app], out)
    run('blood', 'run', part(app, 'pages') or f'{app}/cmd/pages', '--', out)
    if os.path.exists(out + '/cards.html'):
        shared(app, out)
    if app in TEXTS and os.path.exists(out + '/parts.json'):
        divided(out)
    return sorted(n for n in (os.path.relpath(p, out).replace(os.sep, '/')[:-5] for p in glob.glob(glob.escape(out) + '/**/*.html', recursive=True)) if n != 'index')


def divided(out):
    """That every kind of page of a divided site finds all it begins with in its part: what is missing the browser loads while everything stands still."""
    server = Server(('127.0.0.1', 0), functools.partial(Files, directory=out))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        run('node', 'scripts/web/parts.mjs', f'http://localhost:{server.server_port}', f'{ROOT}/.scratch/web/test', out)
    finally:
        server.shutdown()


def shared(app, out):
    """The pictures that are shown with its addresses. They take a browser and some seconds, so those of the same cards stay."""
    kept = f'{ROOT}/.scratch/web/work/{app}.cards'
    said = '\n'.join(mark(p) for p in (out + '/cards.html', out + '/cards.json', ROOT + '/scripts/web/cards.mjs'))
    if os.path.isdir(out + '/cards') and os.path.exists(kept) and open(kept).read() == said:
        for name in ('cards.html', 'cards.json'):
            os.remove(f'{out}/{name}')
        return
    run('node', 'scripts/web/cards.mjs', out, f'{ROOT}/.scratch/web/test')
    os.makedirs(os.path.dirname(kept), exist_ok=True)
    with open(kept, 'w') as f:
        f.write(said)


def types(package):
    """The types of a control in TypeScript, from those of Blood, and whether they are another than before."""
    folder = f'{pack.Packages(ROOT).folder(package)}'
    program = f'{ROOT}/.scratch/web/{package}'
    os.makedirs(os.path.dirname(program), exist_ok=True)
    run('blood', 'build', f'{package}.main', '-o', program)
    told = subprocess.run([program], capture_output=True, text=True)
    if told.returncode:
        raise pack.Wrong(f'{package}: {told.stderr.strip()}')
    path = folder + '/kinds.gen.ts'
    was = open(path).read() if os.path.exists(path) else None
    if was != told.stdout:
        with open(path, 'w') as f:
            f.write(told.stdout)
    return was != told.stdout


def mark(path):
    """What is in a file, as it stands in its address: hosts/web/ui/src/marks.ts, and `serving.Pages` on a server."""
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()[:16]


def put_apart(out, marks):
    """Each file of the app in f/MARK, and the parts of a Wasm beside it: their marks are in it. What is there is never another, so a host may have browsers keep all of f for good."""
    for name, sum_ in marks.items():
        folder = f'{out}/f/{sum_}'
        os.makedirs(folder)
        for path in (f'{out}/{name}', *glob.glob(f'{glob.escape(out)}/{name[:-5]}.[0-9]*.wasm' if name.endswith('.wasm') else '')):
            shutil.copyfile(path, f'{folder}/{os.path.basename(path)}')


def begins_alone(out):
    """Whether the Wasm of the app has in it what web_kit said of its pages, so that they begin without that: hosts/web/ui/src/beforehand.ts."""
    with open(out + '/app.wasm', 'rb') as f:
        return b'blood.worn' in f.read()


def say(out, marks, apart, served):
    """For whoever writes the pages, ui_html.Files, and for blood_app.js, which is the same for every app. `apart`: they lie in f/MARK. `served`: a server writes the pages."""
    parts = {}
    if os.path.exists(out + '/parts.json'):
        with open(out + '/parts.json', encoding='utf-8') as f:
            parts = json.load(f)
    os.makedirs(out + '/f', exist_ok=True)
    later = ['web_kit.wasm'] if begins_alone(out) else []
    with open(out + '/f/marks.json', 'w') as f:
        json.dump({'apart': apart, 'served': served, 'files': [{'name': name, 'mark': sum_, 'parts': parts.get(name, []), **({'later': True} if name in later else {})} for name, sum_ in marks.items()]}, f)


def front(out, app, marks, apart):
    """The page that the browser fills. It is asked for each time, so what it names is always what is there now."""
    all_ = {**marks, 'ui_web.js': mark(out + '/ui_web.js')} if marks else {}
    at = [f'/f/{all_[name]}/{name}' if apart else f'/{name}' + (f'?v={all_[name]}' if all_ else '') for name in ('app.wasm', 'web_kit.wasm', 'ui_web.js')]
    first = ''.join(f'<link rel="preload" as="fetch" crossorigin href="{to}">\n' for to in at[:1 if begins_alone(out) else 2])
    with open(out + '/index.html', 'w') as f:
        f.write(PAGE % (app, first, at[2], json.dumps(marks)))


SCRIPTS = (('main', 'ui_web.js'), ('embed', 'blood_app.js'), ('work', 'work.js'))
BUILT = HOST + '/built'


def bundle(out, app=None):
    """The three scripts. They are the same for every app but one with controls of its own."""
    if not shutil.which('bun'):
        raise pack.Wrong('needs bun to make one file of the TypeScript')
    # What makes the controls that the app brings itself is there before the app begins.
    own = f'{ROOT}/{part(app, "guest")}/own.ts' if app else ''
    for entry, name in SCRIPTS:
        path = f'{HOST}/src/{entry}.ts'
        if entry != 'work' and os.path.exists(own):
            path = f'{out}/{entry}.own.ts'
            with open(path, 'w') as f:
                f.write(f"import '{own}'\nimport '{HOST}/src/{entry}.ts'\n")
        run('bun', 'build', path, '--minify', '--target=browser', f'--outfile={out}/{name}')


def scripts():
    """Writes the scripts to hosts/web/ui/built, for who packs an app without bun. Returns whether something was not as the sources give it."""
    def read(path):
        if not os.path.exists(path):
            return b''
        with open(path, 'rb') as f:
            return f.read()
    sum_ = hashlib.sha256()
    for path in sorted(glob.glob(HOST + '/src/*.ts')):
        sum_.update(os.path.basename(path).encode() + b'\0' + read(path) + b'\0')
    bun = subprocess.run(['bun', '--version'], capture_output=True, text=True, check=True).stdout.strip()
    said = json.loads(read(BUILT + '/made.json') or '{}')
    # Another bun writes the same program in other words.
    if said.get('sources') == sum_.hexdigest() and said.get('bun') != bun:
        return False
    work = ROOT + '/.scratch/web/built'
    os.makedirs(work, exist_ok=True)
    os.makedirs(BUILT, exist_ok=True)
    bundle(work)
    with open(work + '/made.json', 'w') as f:
        f.write(json.dumps({'bun': bun, 'sources': sum_.hexdigest()}, indent=2) + '\n')
    changed = False
    for name in (*(name for _, name in SCRIPTS), 'made.json'):
        if read(f'{work}/{name}') != read(f'{BUILT}/{name}'):
            changed = True
            shutil.copyfile(f'{work}/{name}', f'{BUILT}/{name}')
    return changed


class Files(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm', '.js': 'text/javascript'}

    def send_head(self):
        # An address in the app: the page that was written for it, that for what is not there, or the one that is the same for all.
        path = self.path.split('?')[0]
        if '.' not in path.split('/')[-1] and not os.path.isfile(self.translate_path(path)):
            names = (path.strip('/') or 'index', '404', 'index')
            self.path = next(f'/{n}.html' for n in names if os.path.exists(f'{self.directory}/{n}.html'))
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, *_):
        pass


class Server(http.server.ThreadingHTTPServer):
    # Five connections may wait otherwise, and a browser that leaves one page for the next has more: it is refused then.
    request_queue_size = 128


def serve(folder, port):
    print(f'http://localhost:{port}/')
    Server(('127.0.0.1', port), functools.partial(Files, directory=folder)).serve_forever()


def server_of(app):
    program = f'{ROOT}/.scratch/web/{app}_server'
    run('blood', 'build', package_of(app, 'server') + '.main', '-o', program)
    return program


# What a test in a browser ends with then, as in scripts/web/browser.mjs.
CHROME_FELL = 3


def test(half=None):
    # One that fails says nothing of the others, and they are run all the same.
    failed, took = [], []

    def tried(*words):
        lacks = words[1] == 'WITHOUT=new'
        if half and lacks != (half == 'without'):
            return
        began = time.monotonic()
        ended = subprocess.run(words, cwd=ROOT).returncode
        # A mistake of Chrome that no page can keep from: scripts/web/browser.mjs, at its end. On a busy machine one of four fell so, and three in a row are not taken for that.
        for _ in range(2):
            if ended == CHROME_FELL:
                print('web: Chrome itself fell over, so once more from the beginning: ' + ' '.join(words), flush=True)
                ended = subprocess.run(words, cwd=ROOT).returncode
        if ended:
            failed.append('failed: ' + ' '.join(words))
        took.append((time.monotonic() - began, ('WITHOUT=new ' if lacks else '') + next(w for w in words if w.endswith('.mjs')).split('/')[-1]))

    program, out = server_of('stories'), build('stories', ['/', '/story/3'])
    failed += too_heavy('stories', out)
    for script in ('server', 'embed'):
        tried('node', f'scripts/web/{script}.mjs', program, out, f'{ROOT}/.scratch/web/test')
    out = build('reader')
    failed += too_heavy('reader', out)
    tried('node', 'scripts/web/reader.mjs', out, f'{ROOT}/.scratch/web/test')
    tried('env', 'WITHOUT=new', 'node', 'scripts/web/reader.mjs', out, f'{ROOT}/.scratch/web/test')
    fills = f'{ROOT}/.scratch/web/reader_fills'
    run('blood', 'build', 'reader_hosts_trial.main', '-o', fills)
    tried('node', 'scripts/web/reader_served.mjs', fills, server_of('reader'), out, f'{ROOT}/.scratch/web/test')
    out = build('telling')
    tried('node', 'scripts/web/following.mjs', out, f'{ROOT}/.scratch/web/test')
    tried('env', 'WITHOUT=new', 'node', 'scripts/web/following.mjs', out, f'{ROOT}/.scratch/web/test')
    for app, script in (('gallery', 'gallery'), ('web', 'trial'), ('own_controls', 'own'), ('verx-website', 'site')):
        # The one that is large is divided, and every one of its pages has to go all the same.
        out = build(app, ['/', '/charts', '/motion', '/agent-fleet', '/data-table,/list,/tree', '/image', '/menu,/sheet'] if app == 'gallery' else ())
        failed += too_heavy(app, out)
        # Before anything is opened: those of the last time are of another app by now.
        written = pages(app, out) if app in ('gallery', 'verx-website') else []
        server = Server(('127.0.0.1', 0), functools.partial(Files, directory=out))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://localhost:{server.server_port}/'
        tried('node', f'scripts/web/{script}.mjs', url, f'{ROOT}/.scratch/web/test')
        if app == 'web':
            tried('node', 'scripts/web/below.mjs', out, f'{ROOT}/.scratch/web/test')
            for more in ('kept', 'requests'):
                tried('node', f'scripts/web/{more}.mjs', url, f'{ROOT}/.scratch/web/test')
            # The same in a browser that lacks what not every one has.
            for more in ('trial', 'kept', 'requests'):
                tried('env', 'WITHOUT=new', 'node', f'scripts/web/{more}.mjs', url, f'{ROOT}/.scratch/web/test')
        if app == 'gallery':
            tried('node', 'scripts/web/focus.mjs', url, f'{ROOT}/.scratch/web/test')
            tried('node', 'scripts/web/drags.mjs', url, f'{ROOT}/.scratch/web/test')
            tried('node', 'scripts/web/moors.mjs', url, f'{ROOT}/.scratch/web/test')
            tried('node', 'scripts/web/letters.mjs', url, f'{ROOT}/.scratch/web/test')
            tried('node', 'scripts/web/motion.mjs', url, f'{ROOT}/.scratch/web/test')
            tried('node', 'scripts/web/inks.mjs', url, f'{ROOT}/.scratch/web/test')
            tried('node', 'scripts/web/edits.mjs', url, f'{ROOT}/.scratch/web/test')
            tried('node', 'scripts/web/toll.mjs', url, f'{ROOT}/.scratch/web/test')
            tried('env', 'WITHOUT=new', 'node', 'scripts/web/gallery.mjs', url, f'{ROOT}/.scratch/web/test')
            tried('node', 'scripts/web/rest.mjs', out, f'{ROOT}/.scratch/web/test')
            tried('node', 'scripts/web/beforehand.mjs', out, f'{ROOT}/.scratch/web/test')
            tried('node', 'scripts/web/pages.mjs', url, f'{ROOT}/.scratch/web/test', *written)
    print('How long each took: ' + ', '.join(f'{name} {seconds:.0f} s' for seconds, name in sorted(took, reverse=True)))
    if failed:
        raise pack.Wrong('\n'.join(failed))


def engines(which, built):
    at = os.path.abspath(os.path.expanduser(os.environ.get('PLAYWRIGHT') or ROOT + '/.scratch/engines'))
    if not os.path.isdir(at + '/node_modules/playwright'):
        raise pack.Wrong(f'there is no Playwright in {at}. To install it, and its browsers:\n    npm install --prefix {at} playwright && npx --prefix {at} playwright install webkit firefox\nor name a folder that has it: PLAYWRIGHT=FOLDER')
    # A Playwright of another version has other browsers.
    lacks = subprocess.run(['node', '-e', "const p = require(process.argv[1]); for (const n of process.argv.slice(2)) if (!require('fs').existsSync(p[n].executablePath())) console.log(n)",
                            at + '/node_modules/playwright', *which], capture_output=True, text=True, check=True).stdout.split()
    if lacks:
        raise pack.Wrong(f'this Playwright has no {" and no ".join(lacks)} yet:\n    npx --prefix {at} playwright install {" ".join(lacks)}')
    urls = []
    for app in ('verx-website', 'gallery'):
        out = f'{ROOT}/.scratch/web/{app}'
        if not built:
            build(app)
            pages(app, out)
        elif not os.path.exists(out + '/index.html'):
            raise pack.Wrong(f'{app} is not built: leave out --built')
        server = Server(('127.0.0.1', 0), functools.partial(Files, directory=out))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        urls.append(f'http://localhost:{server.server_port}/')
    run('node', 'scripts/web/engines.mjs', *urls, f'{ROOT}/.scratch/web/test/engines', at, *which)


def work():
    """Work that says something before it is done, in the thread for it but in node: as in a browser where Wasm can stand still, and in an older one."""
    out = f'{ROOT}/.scratch/web/telling'
    os.makedirs(out, exist_ok=True)
    with open(out + '/app.wasm', 'wb') as f:
        f.write(made(pack.Packages(ROOT), 'telling_guest')[0])
    run('node', 'scripts/web/split.mjs', out, '-', '-')
    plain = f'{ROOT}/.scratch/web/telling_plain'
    run('blood', 'build', 'telling_plain.main', '-o', plain)
    for how in (['window', plain], [], ['old']):
        run('node', 'scripts/web/telling.mjs', out + '/app.wasm', *how)


def following():
    """Lines that stay open, in a browser: all that it has, and without what is new. CHROME names another one, such as one in a container that has this folder."""
    out = build('telling')
    for how in ([], ['env', 'WITHOUT=new']):
        run(*how, 'node', 'scripts/web/following.mjs', out, f'{ROOT}/.scratch/web/test')


def check():
    was = open(HOST + '/src/wire.gen.ts').read()
    run('gen/web/generate.sh')
    if open(HOST + '/src/wire.gen.ts').read() != was:
        raise pack.Wrong('wire.gen.ts was not as gen/web writes it; now it is')
    run('tsc', '-p', HOST)
    if scripts():
        raise pack.Wrong('hosts/web/ui/built was not as its sources give it; now it is')
    run('node', 'scripts/web/names.mjs')
    run('node', 'scripts/web/torn.mjs')
    run('node', 'scripts/web/languages.mjs')
    run('node', 'scripts/web/filed.mjs')
    run('node', 'scripts/web/films.mjs')
    run('node', 'scripts/web/toil.mjs')
    run('node', 'scripts/web/pads.mjs')
    run('node', 'scripts/web/inks.mjs')
    # What runs a server that is Wasm, and the entries of one, for Node, Bun and Cloudflare.
    run('tsc', '-p', ROOT + '/e2e/hosts/hosts')
    for package in ('gen/web', 'ui/html'):
        run('blood', 'test', package)
    run('blood', 'check', 'hosts/web/kit')
    run('blood', 'check', 'apps/gallery/cmd/guest')
    run('blood', 'check', 'e2e/web/cmd/guest')
    run('blood', 'check', 'apps/gallery/cmd/pages')
    run('blood', 'check', 'apps/reader/cmd/web')
    run('blood', 'check', 'apps/stories/cmd/guest')
    run('blood', 'check', 'apps/stories/cmd/server')
    run('blood', 'check', 'e2e/own_controls/cmd/guest')
    for package in ('own_trial_web', 'talk_trial'):
        if types(package):
            raise pack.Wrong(f'kinds.gen.ts of {package} was not as its types are; now it is')
    run('tsc', '-p', HOST + '/../page')
    run('tsc', '-p', ROOT + '/e2e/talk')
    run('node', 'scripts/web/talk.mjs')
    run('tsc', '-p', ROOT + '/e2e/own_controls/cmd/guest')
    work()


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = p.add_subparsers(dest='command', required=True)
    for name in ('build', 'serve'):
        c = commands.add_parser(name)
        c.add_argument('app')
        c.add_argument('--release', action='store_true', help='pack it as small as can be, which takes longer')
        c.add_argument('--first', nargs='+', default=[], metavar='/ADDRESS', help='divide the Wasm: what these pages need is loaded first, the rest after it (needs Chrome); /A,/B have one file together')
        if name == 'serve':
            c.add_argument('--port', type=int, default=4180)
    c = commands.add_parser('pages')
    c.add_argument('app')
    c.add_argument('--first', nargs='*', metavar='/ADDRESS', help='as with build; without an address by those that this script knows for the app')
    c.add_argument('--release', action='store_true', help='pack it as small as can be, which takes longer')
    commands.add_parser('types').add_argument('package')
    commands.add_parser('scripts')
    commands.add_parser('test').add_argument('--half', choices=('with', 'without'), help='only in a browser that has all it needs, or only in one that lacks what is new')
    commands.add_parser('check')
    commands.add_parser('work')
    commands.add_parser('following')
    c = commands.add_parser('engines')
    c.add_argument('which', nargs='*', metavar='WHICH', help='webkit or firefox; both without')
    c.add_argument('--built', action='store_true', help='what was built last, as it is')
    a = p.parse_args()
    try:
        if a.command == 'check':
            check()
        elif a.command == 'work':
            work()
        elif a.command == 'following':
            following()
        elif a.command == 'test':
            test(a.half)
        elif a.command == 'engines':
            for name in a.which:
                if name not in ('webkit', 'firefox'):
                    raise pack.Wrong(f'{name} is neither webkit nor firefox')
            engines(a.which or ['webkit', 'firefox'], a.built)
        elif a.command == 'scripts':
            print('written' if scripts() else 'as they were')
        elif a.command == 'types':
            print('written' if types(a.package) else 'as it was')
        elif a.command == 'pages':
            print(f"{len(pages(a.app, build(a.app, FIRST.get(a.app, list)() if a.first == [] else a.first or [], a.release)))} pages")
        else:
            out = build(a.app, a.first, a.release)
            if a.command == 'serve' and writes_pages(a.app):
                run(server_of(a.app), out, str(a.port), '200', '1500')
            elif a.command == 'serve':
                serve(out, a.port)
    except pack.Wrong as e:
        sys.exit(f'web: {e}')


if __name__ == '__main__':
    main()
