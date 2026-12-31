"""Whether a layer around a platform passes on all that `Platform` can do: `python3 scripts/test_platform_layers.py`.

Most functions of `Platform` have a body for platforms that cannot do it. A layer that takes a platform and is one itself gets that body too for what
it does not name, and then the platform behind it is never asked. Nothing else notices."""
import glob
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLATFORM = 'ui/engine/host/protocol.blood'
FOLDERS = ['apps', 'e2e', 'guest', 'hosts', 'probes', 'ui']

# Layers that leave something out on purpose: which functions, or `...` for any, and why.
LEFT_OUT = {
    ('ui/core/flowing_tests.blood', 'Plain'): (..., 'it stands for a platform that can do nothing but the least'),
}


def body_of(code, at):
    """What is between the brace that opens after `at`, at the end of its line, and the one that closes in the first column."""
    start = code.index('{\n', at)
    return code[start:code.index('\n}', start)]


def functions(body):
    return re.findall(r'(?m)^    fn (\w+)', body)


def all_of(code):
    return functions(body_of(code, code.index('pub service Platform ')))


def layers(code):
    """The layers that are a platform and need one, by name."""
    for m in re.finditer(r'(?m)^(?:pub )?layer ([\w.]+)(?:\([^)]*\))?\s*:([^{]*?)\bneeds\s*\{([^}]*)\}', code):
        if any(re.search(r'(?<![\w.])(?:ui_host\.)?Platform(?![\w.])', part) is None for part in (m[2], m[3])):
            continue
        yield m[1], set(functions(body_of(code, m.end())))


def missing(names, has, left_out=()):
    return [] if left_out is ... else [n for n in names if n not in has and n not in left_out]


def read(path):
    with open(os.path.join(ROOT, path), encoding='utf-8') as f:
        return f.read()


class PlatformLayers(unittest.TestCase):
    def setUp(self):
        self.names = all_of(read(PLATFORM))
        self.found = {}
        for folder in FOLDERS:
            for path in glob.glob(f'{ROOT}/{folder}/**/*.blood', recursive=True):
                path = os.path.relpath(path, ROOT)
                for name, has in layers(read(path)):
                    self.found[(path.replace(os.sep, '/'), name)] = has

    def test_all_is_passed_on(self):
        wrong = []
        for (path, name), has in sorted(self.found.items()):
            lost = missing(self.names, has, LEFT_OUT.get((path, name), ((), ''))[0])
            if lost:
                wrong.append(f'{path}: {name} does not pass on ' + ', '.join(lost))
        self.assertEqual(wrong, [])

    def test_it_finds_them(self):
        self.assertIn('apply', self.names)
        self.assertIn('offers', self.names)
        self.assertIn(('ui/webgpu/ui_webgpu.blood', 'Painted'), self.found)
        self.assertIn(('hosts/apple/craft/ui_craft.blood', 'Crafted'), self.found)
        for key in LEFT_OUT:
            self.assertIn(key, self.found, 'it is left out here, and is there no more')

    def test_one_that_is_forgotten_is_named(self):
        code = read('ui/webgpu/ui_webgpu.blood')
        for name in self.names:
            less, count = re.subn(rf'(?m)^    fn {name}\b', '    fn another', code)
            self.assertEqual(count, 1, name)
            self.assertEqual(missing(self.names, dict(layers(less))['Painted']), [name])


if __name__ == '__main__':
    unittest.main()
