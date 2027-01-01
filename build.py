# Joins pages/*.html (in the order of pages/_order.txt) into index.html, then checks it.
# Usage: python build.py      Safe to run at any time, by anyone.
import os, re, sys, time, pathlib
from collections import Counter
from html.parser import HTMLParser
sys.stdout.reconfigure(encoding='utf-8')
root = pathlib.Path(__file__).resolve().parent
names = (root / 'pages/_order.txt').read_text(encoding='utf-8').split()
parts = {n: (root / f'pages/{n}.html').read_text(encoding='utf-8') for n in names}
src = ''.join(parts.values())
tmp = root / f'index.{os.getpid()}.tmp'
tmp.write_text(src, encoding='utf-8', newline='\n')
for _ in range(20):
    try: tmp.replace(root / 'index.html'); break
    except PermissionError: time.sleep(.1)
else: sys.exit('index.html is locked; run again')

VOID = {'meta','link','br','img','input','hr','path','line','circle','rect','polyline','polygon','stop','ellipse','use'}
class P(HTMLParser):
    def __init__(s): super().__init__(); s.stack = []; s.bad = []
    def handle_starttag(s, t, a):
        if t not in VOID: s.stack.append((t, s.getpos()[0]))
    def handle_startendtag(s, t, a): pass
    def handle_endtag(s, t):
        if t in VOID: return
        if s.stack and s.stack[-1][0] == t: s.stack.pop()
        else:
            s.bad.append((t, s.getpos()[0]))
            for i in range(len(s.stack) - 1, -1, -1):
                if s.stack[i][0] == t: del s.stack[i:]; break
bad = []
for n in names[2:-1]:                       # each page file must be balanced on its own
    p = P(); p.feed(parts[n])
    bad += [(n, t, line) for t, line in p.bad + p.stack]
ids = re.findall(r'\sid="([^"]+)"', src)
pages = {i[5:] for i in ids if i.startswith('page-')}
dup = [k for k, v in Counter(ids).items() if v > 1]
broken = sorted({h for h in re.findall(r'href="#([^"]+)"', src) if h not in ids and h not in pages})
missing = [f for f in re.findall(r'(?:href|src)="(assets/[^"]+)"', src) if not (root / f).exists()]
ok = not (bad or dup or broken or missing)
print('BUILD', 'OK' if ok else 'HAS PROBLEMS', f'| {len(src)//1024} KB | {len(pages)} pages')
for label, v in (('unbalanced tags (page, tag, line)', bad[:8]), ('duplicate ids', dup), ('broken links', broken), ('missing files', missing)):
    if v: print(' ', label + ':', v)
sys.exit(0 if ok else 1)
