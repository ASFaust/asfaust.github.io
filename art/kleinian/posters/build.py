"""usage: python build.py [--dpi 400] [--only 1,3]"""
SIZE = lambda n: 'A3' if n[3:] in ('apollonian-gasket', 'fronds', 'hexagonal-whorls') else 'A2'   # recommended print size, in the file name
import argparse, os, subprocess
import sheet
from posters import POSTERS
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'out')
ap = argparse.ArgumentParser(); ap.add_argument('--dpi', type=int, default=400); ap.add_argument('--only', default='')
a = ap.parse_args()
work = os.path.join(OUT, 'work'); os.makedirs(work, exist_ok=True)
only = [int(x) for x in a.only.split(',') if x]
for i, P in enumerate(POSTERS):
    if only and i + 1 not in only: continue
    s = a.dpi / 25.4; W, H = round(sheet.PW * s), round(sheet.PH * s)
    name = f"{i + 1:02d}-{P['slug']}"
    surf, r = P['art'](s, W, H, P['style'])
    png = os.path.join(work, f'{name}-{a.dpi}.png'); surf.write_to_png(png)
    Q = dict(P); Q['text'] = P['text'](r); Q['captions'] = P.get('captions', [])
    page = os.path.join(work, f'{name}-{a.dpi}.html'); open(page, 'w').write(sheet.page(i, Q, png, len(POSTERS)))
    pdf = os.path.join(OUT if a.dpi >= 300 else work, f'{name}-{SIZE(name)}.pdf' if a.dpi >= 300 else f'{name}.pdf'); sheet.pdf(page, pdf)
    subprocess.run(['pdftoppm', '-png', '-r', '60', '-singlefile', pdf, os.path.join(work, f'{name}-preview')], check=True)
    print(name, r['n'], 'lines ->', pdf, flush=True)
