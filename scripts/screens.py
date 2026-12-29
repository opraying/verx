#!/usr/bin/env python3
"""Does the gallery still look as it did? Pictures of its pages are kept before a change and compared with those after it.

    scripts/screens.py keep                        a dozen pages: light and dark, English and Chinese, wide and narrow
    scripts/screens.py check                       takes them again and tells what differs, the most first; ends with 1 if something does
    scripts/screens.py keep --all                  every page, light and dark; check --all after it tells also which are gone
    scripts/screens.py check --pages button,card [--looks light,dark] [--skins default] [--languages en,zh-CN] [--widths 1100,420]
    scripts/screens.py check --on ipad --of DIR    compares pictures that were taken elsewhere, PNG files of the same names

On a Mac no window opens, and the clock of the pages is set by the one who takes them, so nothing differs by chance and every color counts. With --of
only what is plain to see does.

What is kept is in tmp/screens/ON/kept, one set for each system, here and not in git: it is large, and another version of a system draws
letters in another way. To compare with another checkout, --kept says where its set is. In tmp/screens/ON/diff is each that differs: as it was, as
it is, and the difference in red.
"""
import argparse
import filecmp
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Page, look, skin, language and width.
FEW = ['button.light.default.en.1100', 'button.dark.default.en.1100', 'text.light.default.zh-CN.1100', 'styles.light.default.en.1100', 'data-table.light.default.en.1100',
       'data-table.dark.default.zh-CN.420', 'task-workbench.light.default.zh-CN.1100', 'task-workbench.dark.default.en.420', 'dashboard.light.shadcn.en.1100', 'chat.dark.default.en.1100',
       'animations.light.default.en.1100', 'animations.light.material3.zh-CN.420']
HEIGHT = 800


def blood(*words):
    env = dict(os.environ, PATH=os.path.expanduser('~/.blood/bin:') + os.environ['PATH'])
    return subprocess.run(['blood', 'run', *words], cwd=ROOT, env=env, stdout=subprocess.PIPE, text=True)


def names(folder):
    return sorted(n[:-4] for n in os.listdir(folder) if n.endswith('.png')) if os.path.isdir(folder) else []


def anew(folder):
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)


def every_page():
    with open(ROOT + '/apps/gallery/app/catalog.blood') as f:
        return [line.split('"')[1] for line in f if line.startswith('    Page { id: "')]


def shots(o):
    if not o.pages and not o.all:
        return FEW
    known = every_page()
    pages = known if o.all else o.pages.split(',')
    # The gallery shows its first page for a name it does not have.
    if none := [x for x in pages if x not in known]:
        sys.exit(f'the gallery has no page {", ".join(none)}: the names are the ids in apps/gallery/app/catalog.blood')
    return [f'{p}.{look}.{skin}.{language}.{width}' for p in pages for look in o.looks.split(',') for skin in o.skins.split(',')
            for language in o.languages.split(',') for width in o.widths.split(',')]


def take(o, folder):
    anew(folder)
    if o.of:
        for n in names(o.of):
            shutil.copy(f'{o.of}/{n}.png', folder)
        return
    if o.on != 'mac':
        sys.exit('only a Mac is asked for pictures here; for others --of says where they are')
    if blood('apps/gallery/cmd/macos', '--', 'screens', folder, str(HEIGHT), *shots(o)).returncode:
        sys.exit('not all pictures could be taken')


def check(o, kept, new, diff):
    anew(diff)
    before, after = names(kept), names(new)
    lines = [f'{n}: was not kept' for n in after if n not in before]
    if o.all:
        # A page that is gone, or whose name changed. Kept ones in a look nobody asked for now say nothing.
        asked = {n.split('.', 1)[1] for n in shots(o)}
        lines += [f'{n}: was kept, and is not there any more' for n in before if n not in after and n.split('.', 1)[1] in asked]
    other = [n for n in after if n in before and not filecmp.cmp(f'{kept}/{n}.png', f'{new}/{n}.png', shallow=False)]
    if other:
        done = blood('toolchain/picture_diff', '--', kept, new, diff, 'loose' if o.of else 'exact', *other)
        if done.returncode not in (0, 1):
            sys.exit(done.stdout + 'the pictures could not be compared')
        found = [line.split('\t') for line in done.stdout.splitlines()]
        lines += [f'{name}: another size, {where}' for name, count, where in found if count == 'size']
        found = sorted((f for f in found if f[1] != 'size'), key=lambda f: -int(f[1]))
        lines += [f'{name}: {count} pixels in {where}\n    {diff}/{name}.png' for name, count, where in found]
    print('\n'.join(lines) or f'all {len(after)} pictures are as they were')
    return 1 if lines else 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('what', choices=['keep', 'check'])
    p.add_argument('--all', action='store_true')
    p.add_argument('--pages', default='')
    p.add_argument('--looks', default='light,dark')
    p.add_argument('--skins', default='default')
    p.add_argument('--languages', default='en')
    p.add_argument('--widths', default='1100')
    p.add_argument('--on', default='mac')
    p.add_argument('--of')
    p.add_argument('--kept')
    o = p.parse_args()
    shots(o)
    at = f'{ROOT}/tmp/screens/{o.on}'
    kept = os.path.abspath(o.kept or at + '/kept')
    if o.what == 'keep':
        take(o, at + '/new')
        os.makedirs(kept, exist_ok=True)
        # Those of other pages stay.
        for n in names(at + '/new'):
            shutil.move(f'{at}/new/{n}.png', f'{kept}/{n}.png')
        print(f'{len(names(kept))} pictures are kept in {kept}')
        return 0
    if not names(kept):
        sys.exit(f'nothing is kept in {kept}: scripts/screens.py keep, before the change')
    take(o, at + '/new')
    return check(o, kept, at + '/new', at + '/diff')


sys.exit(main())
