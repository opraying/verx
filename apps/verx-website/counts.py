"""Counts what /features says of the repository, and writes it into app/features_counts.blood: python3 apps/verx-website/counts.py. By git, so that what is built or tried here does not count."""
import os, re, subprocess
here = os.path.dirname(os.path.abspath(__file__))
root = subprocess.run(['git', 'rev-parse', '--show-toplevel'], cwd=here, capture_output=True, text=True, check=True).stdout.strip()

def lines(*command):
    r = subprocess.run(['git', *command], cwd=root, capture_output=True, text=True)
    # 1 is what `git grep` says of nothing found.
    if r.returncode > 1: raise SystemExit(r.stderr)
    return r.stdout.splitlines()

def found(pattern, *where): return len(lines('grep', '-hE', pattern, '--', *where))

# The examples of docs/blood_issues and what the generators are made of are no part of the framework.
APART = ('docs/', 'gen/', 'vendor/')
packages = [p for p in lines('ls-files', '*/package.blood') if not p.startswith(APART)]
bindings = [p for p in packages if p.startswith('bindings/')]
systems = ['apple', 'windows', 'linux', 'android']
bound = {s: found('^pub fn ', f'bindings/{s}') for s in systems}
icons = int(re.search(r'\[str; (\d+)\]', open(f'{root}/ui/kit/icon_names.blood').read())[1])
out = f'''// What the repository has, counted by apps/verx-website/counts.py. Never by hand: run that again.
namespace verx_website

const PACKAGES: i64 = {len(packages) - len(bindings)}
const BINDINGS: i64 = {len(bindings)}
const TESTS: i64 = {found('^test "', '*.blood', *(f':!{x}' for x in APART))}
const ICONS: i64 = {icons}
/// The functions of the bindings, for each of the systems.
const BOUND: [(str, i64); 4] = [{', '.join(f'("{n}", {bound[s]})' for n, s in [('Apple', 'apple'), ('Windows', 'windows'), ('Android', 'android'), ('Linux', 'linux')])}]
'''
open(f'{here}/app/features_counts.blood', 'w').write(out)
print(out)
