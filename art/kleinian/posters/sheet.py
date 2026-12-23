"""The A2 sheet: common type and layout (HTML, printed to PDF by Chrome) over a full-page raster from cairo."""
import os, subprocess, html
FONTS = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'fonts'))
PW, PH = 420.0, 594.0
M = 24.0  # side margin, mm
NUM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']
SERIES = 'Kleinian Limit Sets'
CRED_L = 'Drawn with the depth-first search of Mumford, Series &amp; Wright, <span class="it">Indra’s Pearls</span>'
CRED_R = 'Andreas Faust · asfaust.github.io/art/kleinian'

def face(fam, file, style='normal'):
    return f"@font-face{{font-family:'{fam}';font-style:{style};font-weight:200 900;src:url('file://{FONTS}/{file}') format('woff2');}}"

def cnum(re, im, d=4):
    """a complex number for print"""
    f = lambda v: f'{abs(v):.{d}f}'
    if abs(im) < 0.5 * 10 ** -d: return ('−' if re < 0 else '') + f(re)
    if abs(re) < 0.5 * 10 ** -d: return ('−' if im < 0 else '') + f(im) + '<i>i</i>'
    return ('−' if re < 0 else '') + f(re) + (' − ' if im < 0 else ' + ') + f(im) + '<i>i</i>'

def eq(lhs, num, den):
    return f'<div class="eq"><span class="lhs">{lhs}</span><span class="frac"><span>{num}</span><span>{den}</span></span></div>'

def mobius(name, g, d=4):
    """the map with matrix g (8 floats: p q r s as re, im) written out"""
    p, q, r, s = [(g[2 * k], g[2 * k + 1]) for k in range(4)]
    t = lambda c, z: (f'({cnum(*c, d)})' if abs(c[0]) > 1e-9 and abs(c[1]) > 1e-9 else cnum(*c, d)) + ('<i>z</i>' if z else '')
    return eq(f'<i>{name}</i>(<i>z</i>) =', f'{t(p, 1)} + {t(q, 0)}', f'{t(r, 1)} + {t(s, 0)}')

FAMILY = eq('<i>a</i>(<i>z</i>) =', '<i>t</i><i>z</i> + <i>i</i>(<i>t</i> − 2)', '−<i>i</i>(<i>t</i> + 2)<i>z</i> + <i>t</i>') + \
         eq('<i>b</i>(<i>z</i>) =', '(1 − <i>i</i>)<i>z</i> + 1', '<i>z</i> + 1 + <i>i</i>')

def page(i, P, png, total=6):
    st = P['style']; t = P['text']
    over = ''.join(f'<div class="abs cap" style="left:{x - w / 2}mm;top:{y}mm;width:{w}mm">{h}</div>' for x, y, w, h in P.get('captions', []))
    cols = ''.join(f'<div class="col">{c}</div>' for c in t['cols'])
    return f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
{face('KSerif', 'source-serif-4-latin-opsz-normal.woff2')}
{face('KSerif', 'source-serif-4-latin-opsz-italic.woff2', 'italic')}
{face('KSans', 'source-sans-3-latin-wght-normal.woff2')}
{face('KMono', 'source-code-pro-latin-wght-normal.woff2')}
@page {{ size: {PW}mm {PH}mm; margin: 0; }}
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
html, body {{ width: {PW}mm; height: {PH}mm; }}
body {{ position: relative; overflow: hidden; color: {st['fg']}; font-family: KSerif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
img.art {{ position: absolute; left: 0; top: 0; width: {PW}mm; height: {PH}mm; }}
.abs {{ position: absolute; }}
.it {{ font-style: italic; }}
.label {{ font-family: KSans; font-weight: 600; font-size: 10.5pt; letter-spacing: 0.22em; text-transform: uppercase; color: {st['fg2']}; }}
.head {{ left: {M}mm; right: {M}mm; top: 21mm; display: flex; justify-content: space-between; align-items: baseline; }}
.no {{ font-family: KSerif; font-style: italic; font-weight: 400; font-size: 15pt; letter-spacing: 0.02em; text-transform: none; }}
.foot {{ left: {M}mm; right: {M}mm; bottom: 20mm; }}
.cols {{ display: grid; grid-template-columns: {t.get('grid', '122mm 1fr 1fr')}; column-gap: 10mm; align-items: start; }}
.cols > div:first-child {{ align-self: end; }}
h1 {{ font-weight: 300; font-size: {t.get('size', 60)}pt; line-height: 0.98; letter-spacing: -0.018em; font-variation-settings: 'opsz' 60; }}
.lead {{ margin-top: 6mm; font-size: 15pt; line-height: 1.36; font-style: italic; font-variation-settings: 'opsz' 18; max-width: 112mm; }}
.col {{ font-size: 10.4pt; line-height: 1.43; font-variation-settings: 'opsz' 10; hyphens: manual; }}
.col h3 {{ font-family: KSans; font-weight: 600; font-size: 8.2pt; letter-spacing: 0.18em; text-transform: uppercase; color: {st['fg2']};
          border-top: 0.25mm solid {st['rule']}; padding-top: 1.6mm; margin: 3.2mm 0 1.2mm; }}
.col h3:first-child {{ margin-top: 0; }}
.col p + p {{ margin-top: 1.6mm; }}
.eq {{ display: flex; align-items: center; gap: 1.6mm; margin: 1.8mm 0 2.2mm; font-size: 10.4pt; white-space: nowrap; }}
.frac {{ display: inline-flex; flex-direction: column; align-items: center; }}
.frac span {{ padding: 0 1.2mm; line-height: 1.5; }}
.frac span + span {{ border-top: 0.22mm solid {st['fg']}; }}
.mono {{ font-family: KMono; font-size: 0.86em; }}
.nw {{ white-space: nowrap; }}
.cap {{ text-align: center; font-size: 10pt; line-height: 1.4; color: {st['fg']}; }}
.cap .f {{ font-size: 15pt; font-variation-settings: 'opsz' 18; }}
.cap .m {{ font-family: KMono; font-size: 8pt; color: {st['fg2']}; display: block; }}
.cred {{ margin-top: 7mm; display: flex; justify-content: space-between; font-family: KSans; font-weight: 500; font-size: 8.2pt; letter-spacing: 0.16em; text-transform: uppercase; color: {st['fg2']}; }}
.cred .it {{ font-style: normal; }}
{t.get('css', '')}
</style></head><body>
<img class="art" src="file://{png}">
<div class="abs head label"><span>{SERIES}</span><span class="no">{NUM[i]} <span style="opacity:.6">/ {NUM[total - 1]}</span></span></div>
{over}
<div class="abs foot">
  <div class="cols">
    <div><h1>{t['title']}</h1><p class="lead">{t['lead']}</p></div>
    {cols}
  </div>
  <div class="cred"><span>{CRED_L}</span><span>{CRED_R}</span></div>
</div>
</body></html>'''

def pdf(htmlfile, out):
    subprocess.run(['google-chrome', '--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--hide-scrollbars',
                    f'--print-to-pdf={out}', 'file://' + htmlfile], check=True, stderr=subprocess.DEVNULL)
