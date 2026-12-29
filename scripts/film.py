#!/usr/bin/env python3
"""Takes a motion in the gallery picture by picture, on a clock of its own: twice the same comes out the same. On a Mac, without a window.

    scripts/film.py PAGE CUES MILLISECONDS [--fps 60] [--part X,Y,WIDTH,HEIGHT] [--size 1100,800] [--look dark] [--skin NAME]
                                           [--out DIR] [--twice]

    scripts/film.py animations click:60:480@0,click:60:480@200 800

CUES are what is done and when, in points from the top left corner and milliseconds: click, press, hover, focus, and down, move and up
for a drag. A second goes by before the first picture, so that what comes in by itself is there.

In DIR, or tmp/film/PAGE, are then 0000.png and so on; at-0.png to at-100.png, five of them; strip.png, all with their times; far.tsv, how far each
is from the one before; and film.mp4 if there is an ffmpeg. Pictures that jump are named here and red in strip.png: they are much farther
from the one before than those around them. --twice takes it again and says whether every picture is the same.
"""
import argparse
import filecmp
import glob
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def take(options, folder):
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    width, height = options.size.split(',')
    env = dict(os.environ, PATH=os.path.expanduser('~/.blood/bin:') + os.environ['PATH'])
    done = subprocess.run(['blood', 'run', 'apps/gallery/cmd/macos', '--', 'film', options.page, options.look, options.skin, folder, height, width,
                           str(options.milliseconds), str(options.fps), options.cues, options.part.replace(',', ':')], cwd=ROOT, env=env)
    if done.returncode:
        sys.exit('it could not be taken')


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('page')
    p.add_argument('cues')
    p.add_argument('milliseconds', type=int)
    p.add_argument('--fps', type=int, default=60)
    p.add_argument('--part', default='')
    p.add_argument('--size', default='1100,800')
    p.add_argument('--look', default='light', choices=['light', 'dark'])
    p.add_argument('--skin', default='default')
    p.add_argument('--out')
    p.add_argument('--twice', action='store_true')
    options = p.parse_args()
    folder = os.path.abspath(options.out or f'{ROOT}/tmp/film/{options.page}')
    # It is emptied first.
    if os.path.exists(folder) and os.listdir(folder) and not os.path.exists(folder + '/far.tsv'):
        sys.exit(f'{folder} has something else in it')
    take(options, folder)
    with open(folder + '/far.tsv') as f:
        rows = [line.rstrip('\n').split('\t') for line in f][1:]
    jumps = [r for r in rows if r[3]]
    for r in jumps:
        print(f'jumps at {r[1]} ms: {folder}/{int(r[0]):04}.png')
    if not jumps:
        print('no jumps')
    if shutil.which('ffmpeg'):
        # An even number of pixels to each side, as the format wants it.
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(options.fps), '-i', folder + '/%04d.png', '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2',
                        '-pix_fmt', 'yuv420p', folder + '/film.mp4'], check=True)
    else:
        print('no film.mp4: there is no ffmpeg here')
    if options.twice:
        again = folder + '-again'
        take(options, again)
        names = [os.path.basename(n) for n in sorted(glob.glob(folder + '/[0-9]*.png'))]
        other = [n for n in names if not filecmp.cmp(f'{folder}/{n}', f'{again}/{n}', shallow=False)]
        shutil.rmtree(again)
        if other:
            sys.exit('not the same the second time: ' + ', '.join(other))
        print(f'all {len(names)} pictures are the same the second time')
    print(folder + '/strip.png')


main()
