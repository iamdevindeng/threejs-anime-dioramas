#!/usr/bin/env python3
"""Collect every character used by the scene source + hiragana/katakana and subset the bundled
Zen Maru Gothic fonts to small WOFF2 files. Run from project root: .venv/bin/python scripts/subset-fonts.py"""
import pathlib, shutil, subprocess, sys

root = pathlib.Path(__file__).resolve().parent.parent
chars = set(chr(c) for c in range(0x20, 0x7f))
chars |= set('　、。・：；！？「」『』（）［］｛｝【】〜～ー…―—–“”‘’¥￥×÷±°℃→←↑↓★☆●○◎◆◇■□▲△▼▽※〒♪♫♡♥')
# full hiragana + katakana so any dynamic snippets render cleanly
for a, b in [(0x3041, 0x3096), (0x30a1, 0x30fa), (0xff01, 0xff5e)]:
    for c in range(a, b + 1):
        chars.add(chr(c))
for p in list((root / 'src').glob('*.js')) + [root / 'index.template.html']:
    chars |= set(p.read_text(encoding='utf-8'))
text = ''.join(sorted(c for c in chars if c not in '\x00\r\n'))
tmp = root / 'shots' / '_glyphs.txt'
tmp.parent.mkdir(exist_ok=True)
tmp.write_text(text, encoding='utf-8')
print('glyph set:', len(text))
fontdir = root / 'assets' / 'fonts'
venv_pyft = root / '.venv' / 'bin' / 'pyftsubset'
pyft = str(venv_pyft) if venv_pyft.exists() else (shutil.which('pyftsubset') or 'pyftsubset')
for weight, name in [('Bold', 'ZenMaruGothic-Bold'), ('Black', 'ZenMaruGothic-Black')]:
    src = fontdir / (name + '.ttf')
    dst = fontdir / (name + '.subset.woff2')
    cmd = [pyft, str(src), '--text-file=' + str(tmp), '--flavor=woff2', '--output-file=' + str(dst), '--layout-features=*', '--no-hinting', '--desubroutinize', '--name-IDs=*', '--drop-tables+=DSIG']
    subprocess.run(cmd, check=True)
    print(weight, '->', dst.name, dst.stat().st_size // 1024, 'KB')
