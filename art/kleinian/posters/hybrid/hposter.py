"""Two kinds of A2 sheet joining the polyhedra (Conway operators, canonical form) with limit sets:
  family : a family of solids housed in the cells of one polyhedron's quincuncial gasket tiling
  form   : one solid, its circles on the sphere, and the tiling they unfold into
usage: python hposter.py [--dpi 100] family form:aC form:tI ..."""
import sys, os, math, cairo, numpy as np, subprocess
from scipy import ndimage
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..'))
import klein as K, packing as Pk, pixel as Px, polydraw as PD, sheet as S
ROOT = os.path.abspath(os.path.join(HERE, '..', 'out'))
PW, PH = 420.0, 594.0

# ---------- pictures ----------
def paint(ids, pal, ink, lw, gamma=0.8, top=1.0):
    """ids: one number per disk, −1 on the limit set. Disks coloured by their size on the sheet, ink lines lw px wide between them."""
    H, W = ids.shape
    u, inv, cnt = np.unique(ids.ravel(), return_inverse=True, return_counts=True)
    cnt = np.where(u < 0, 1, cnt)
    t = np.clip(np.log(cnt) / math.log(cnt.max()) / top, 0, 1) ** gamma
    col = (K.lut(pal, t) * 255).astype(np.float32)[inv].reshape(H, W, 3)
    e = ids < 0
    e[:, :-1] |= ids[:, :-1] != ids[:, 1:]; e[:-1, :] |= ids[:-1, :] != ids[1:, :]
    a = np.clip(lw / 2 + 0.5 - ndimage.distance_transform_edt(~e), 0, 1).astype(np.float32)[:, :, None]
    return col * (1 - a) + np.array(K.rgb(ink), np.float32) * 255 * a

def to_surface(col):
    H, W = col.shape[:2]
    s = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H); a = K.surf_array(s)
    a[:, :, 0], a[:, :, 1], a[:, :, 2] = col[:, :, 2], col[:, :, 1], col[:, :, 0]
    s.mark_dirty(); return s

def disk_ids(x, V, F, maxit=70):
    x = np.where(np.isfinite(x).all(1)[:, None], x, np.array([0, 0, -1.0]))
    n, word, vi = Px.disks(x, V, F, maxit)
    k = word * 4099 + vi; k[n >= maxit] = -1
    return k, n, vi

def tiling(W, H, ufun, V, F, R, rows=160):
    ids = np.empty((H, W), np.int64)
    X = np.arange(W) + 0.5
    for r0 in range(0, H, rows):
        r1 = min(H, r0 + rows)
        u = ufun(X[None, :], (np.arange(r0, r1) + 0.5)[:, None])
        ids[r0:r1] = disk_ids(Px.sphere(Px.sl(u.ravel())) @ R, V, F)[0].reshape(r1 - r0, W)
    return ids

def globe(ctx, cx, cy, r, Rv, pos, faces, V, F, pal, ink, lw, mode, st):
    """the unit sphere seen as the solid is seen (orthographic). mode 'caps': only the solid's own circles; 'full': all reflections"""
    D = int(2 * r) + 4; c = D / 2
    Y, X = np.mgrid[0:D, 0:D]; X = (X + 0.5 - c) / r; Y = (c - Y - 0.5) / r
    rr = X * X + Y * Y; ins = rr < 1; Z = np.sqrt(np.clip(1 - rr, 0, 1))
    k, n, vi = disk_ids(np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1) @ Rv, V, F)
    if mode == 'caps':
        own = (n == 0) & (vi >= 0)
        ids = np.where(own, vi, 10 ** 9).reshape(D, D)
        col = paint(ids, [st['ground'], st['ground'], pal[-1]], ink, lw, 1.0)
        col[~own.reshape(D, D)] = np.array(K.rgb(st['ground'])) * 255 * 1.0
        e = np.zeros((D, D), bool); e[:, :-1] |= ids[:, :-1] != ids[:, 1:]; e[:-1, :] |= ids[:-1, :] != ids[1:, :]
        a = np.clip(lw / 2 + 0.5 - ndimage.distance_transform_edt(~e), 0, 1)[:, :, None]
        base = np.where(own.reshape(D, D)[:, :, None], np.array(K.rgb(pal[-1])) * 255, np.array(K.rgb(st['ground'])) * 255)
        col = base * (1 - a) + np.array(K.rgb(ink)) * 255 * a
    else:
        col = paint(k.reshape(D, D), pal, ink, lw)
    col = col * (0.86 + 0.14 * Z[:, :, None])
    ctx.save(); ctx.arc(cx, cy, r, 0, 7); ctx.clip()
    ctx.set_source_surface(to_surface(col), cx - c, cy - c); ctx.paint(); ctx.restore()
    ctx.arc(cx, cy, r, 0, 7); ctx.set_source_rgb(*K.rgb(ink)); ctx.set_line_width(lw); ctx.stroke()
    if mode == 'caps':
        th = np.linspace(0, 2 * math.pi, 241)
        ctx.set_source_rgb(*K.rgb(st['mirror'])); ctx.set_line_width(lw * 0.9)
        for f in F:                                       # the face circles: the mirrors
            m = f[:3] / np.linalg.norm(f[:3]); h = f[3] / np.linalg.norm(f[:3])
            e1 = np.cross(m, [0.3, 0.5, 0.81]); e1 /= np.linalg.norm(e1); e2 = np.cross(m, e1)
            p = (h * m + math.sqrt(1 - h * h) * (np.cos(th)[:, None] * e1 + np.sin(th)[:, None] * e2)) @ Rv.T
            pen = False
            for q in p:
                if q[2] > 0:
                    (ctx.line_to if pen else ctx.move_to)(cx + r * q[0], cy - r * q[1]); pen = True
                else: pen = False
            ctx.stroke()
        rad = np.linalg.norm(pos, axis=1).max()
        PD.draw(ctx, pos, faces, cx, cy, 2 * r * rad, {}, ink=st['wire'], lw=lw * 0.9, R=Rv, fill=False)

SIDES = {3: '#f4bd55', 4: '#d9703c', 5: '#c2415a', 6: '#f6ead7', 8: '#8c2f45', 10: '#5b3a78', 'default': '#f6ead7'}

# ---------- sheet (HTML over the raster) ----------
def html(png, st, body, css=''):
    f = S.face
    return f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
{f('KSerif', 'source-serif-4-latin-opsz-normal.woff2')}
{f('KSerif', 'source-serif-4-latin-opsz-italic.woff2', 'italic')}
{f('KSans', 'source-sans-3-latin-wght-normal.woff2')}
{f('KMono', 'source-code-pro-latin-wght-normal.woff2')}
@page {{ size: {PW}mm {PH}mm; margin: 0; }}
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
html, body {{ width: {PW}mm; height: {PH}mm; }}
body {{ position: relative; overflow: hidden; color: {st['fg']}; font-family: KSerif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
img.art {{ position: absolute; left: 0; top: 0; width: {PW}mm; height: {PH}mm; }}
.abs {{ position: absolute; }}
i, .it {{ font-style: italic; }}
h1 {{ font-weight: 300; line-height: 0.98; letter-spacing: -0.018em; font-variation-settings: 'opsz' 60; }}
.lead {{ font-style: italic; font-variation-settings: 'opsz' 18; line-height: 1.34; }}
.tx {{ font-size: 10.4pt; line-height: 1.43; font-variation-settings: 'opsz' 10; }}
.tx p + p {{ margin-top: 1.6mm; }}
h3 {{ font-family: KSans; font-weight: 600; font-size: 8.2pt; letter-spacing: 0.18em; text-transform: uppercase; color: {st['fg2']}; margin: 0 0 1.4mm; }}
.tx p + h3 {{ margin-top: 3.2mm; }}
.sm {{ font-family: KSans; font-weight: 500; font-size: 8.2pt; letter-spacing: 0.16em; text-transform: uppercase; color: {st['fg2']}; }}
.mono {{ font-family: KMono; font-size: 0.9em; }}
{css}
</style></head><body><img class="art" src="file://{png}">{body}</body></html>'''

# ---------- sheet 1: a family in a tiling ----------
FAM = [('C', 'cube'), ('tC', 'truncated cube'), ('aC', 'cuboctahedron'),
       ('O', 'octahedron'), ('tO', 'truncated octahedron'), ('jC', 'rhombic dodecahedron'),
       ('eC', 'rhombicuboctahedron'), ('bC', 'truncated cuboctahedron'), ('sC', 'snub cube')]
def family(s):
    W, H = round(PW * s), round(PH * s)
    st = dict(fg='#1b1a18', fg2='#6f6a60', pal=['#0f2a43', '#17506f', '#2f8ba6', '#8fcbc9', '#f1ead9'], ink='#161514')
    P = 140.0; y0 = 17.0                       # pitch of the large cells, mm; they sit at (70 + 140k, y0 + 70 + 140m)
    polys = Pk.polyhedra('O', *[n for n, _ in FAM])
    pos, faces = polys['O']; V, F = Pk.caps(pos, faces)
    R = Pk.rotation_to_pole(V[0, :3] / np.linalg.norm(V[0, :3]))
    k = Px.QL * math.sqrt(2) / P / s * np.exp(1j * math.pi / 4)
    ids = tiling(W, H, lambda X, Y: (X + 1j * (y0 * s - Y)) * k, V, F, R)
    surf = to_surface(paint(ids, st['pal'], st['ink'], 0.3 * s, top=0.94)); ctx = cairo.Context(surf)
    Rv = PD.view()
    for q, (name, _) in enumerate(FAM):
        cx, cy = 70 + P * (q % 3), y0 + 70 + P * (q // 3)
        PD.draw(ctx, *polys[name], cx * s, (cy - 4) * s, 80 * s, SIDES, ink=st['ink'], lw=0.32 * s, R=Rv, shade=0.4)
    for j in range(3):
        for i in range(2):
            name = 'C' if (i + j) % 2 else 'O'
            PD.draw(ctx, *polys[name], (140 + P * i) * s, (y0 + P * (j + 1)) * s, 24 * s, {'default': '#2f8ba6'}, ink=st['ink'], lw=0.25 * s, R=Rv, shade=0.45)
    caps = ''.join(f'<div class="abs cap" style="left:{70 + P * (q % 3) - 50}mm;top:{y0 + 70 + P * (q // 3) + 43}mm"><span class="mono">{n}</span> &nbsp;{d}</div>' for q, (n, d) in enumerate(FAM))
    yb = y0 + 70 + 3 * P
    disc = lambda q, inner: f'<div class="abs disc" style="left:{70 + P * q - 47}mm;top:{yb - 50}mm">{inner}</div>'
    body = caps + disc(0, '''<div class="tx"><h3>The ground</h3><p>The pattern comes from the octahedron. Shaped so that its edges touch a ball, it marks six circles there, one round each corner. Its eight faces cut the ball in eight more, which act as mirrors. Reflect the six circles in them, then the images, and so on, and the gaps fill with smaller and smaller circles. A map projection of 1879, made for maps of the Earth, unfolds the ball into a square, and the squares tile the sheet.</p></div>''') \
        + disc(1, '''<div class="ttl"><h1>The Cube<br>and Its Kin</h1><p class="lead">Nine solids from Conway’s operators, housed in a pattern drawn by the octahedron.</p><p class="sm" style="margin-top:7mm">Andreas Faust<br>asfaust.github.io/art</p></div>''') \
        + disc(2, '''<div class="tx"><h3>The solids</h3><p>Conway’s notation builds each one from the cube <span class="mono">C</span>, a letter at a time: <span class="mono">t</span> cuts off the corners, <span class="mono">a</span> cuts them down to the middle of the edges, <span class="mono">j</span> is its dual, <span class="mono">e</span> pushes the faces apart, <span class="mono">b</span> cuts the corners of <span class="mono">a</span>, <span class="mono">s</span> gives <span class="mono">e</span> a twist. The octahedron <span class="mono">O</span> is the cube’s dual, with corners and faces swapped. Faces are coloured by their number of sides. The two seeds sit in the small cells between.</p></div>''')
    css = f'''.cap {{ width: 100mm; text-align: center; font-size: 12pt; font-style: italic; color: {st['fg']}; }} .cap .mono {{ font-style: normal; font-weight: 600; }}
.disc {{ width: 94mm; height: 100mm; display: flex; align-items: center; }}
.ttl {{ text-align: center; width: 100%; }} .ttl h1 {{ font-size: 43pt; }} .ttl .lead {{ font-size: 13pt; margin: 5mm 3mm 0; }}'''
    return surf, html, st, body, css, 'h1-cube-and-its-kin'

# ---------- sheet 2: one form ----------
FORMS = {
 'aC': dict(name='cuboctahedron', title='Cuboctahedron', pole='f', lam=1.0, bg='#17110f', pal=['#3a1020', '#8c2f39', '#d1602c', '#f0b44c', '#f6ead7'],
            how='the cube with its corners cut off down to the middle of the edges, <span class="mono">aC</span> in Conway’s notation'),
 'tI': dict(name='truncated icosahedron', title='Truncated<br>Icosahedron', pole='f', lam=1.0, bg='#0c1620', pal=['#0f2a43', '#17506f', '#2f8ba6', '#8fcbc9', '#f1ead9'],
            how='the icosahedron with its twelve corners cut off, <span class="mono">tI</span> in Conway’s notation: the football'),
 'T': dict(name='tetrahedron', title='Tetrahedron', view=(0.25, 0.2), pole='e', lam=1.0, bg='#17110f', pal=['#3a1020', '#8c2f39', '#d1602c', '#f0b44c', '#f6ead7'],
           how='four triangles, <span class="mono">T</span> in Conway’s notation'),
 'D': dict(name='dodecahedron', title='Dodecahedron', pole='f', lam=1.6, bg='#17110f', pal=['#2b1d4f', '#7a2a5e', '#d1492c', '#e9a23b', '#f6ead7'],
           how='twelve pentagons, <span class="mono">D</span> in Conway’s notation'),
 'C': dict(name='cube', title='Cube', pole='f', lam=1.0, bg='#0c1620', pal=['#0f2a43', '#17506f', '#2f8ba6', '#8fcbc9', '#f1ead9'], how='<span class="mono">C</span> in Conway’s notation'),
}
WORDS = {4: 'four', 6: 'six', 8: 'eight', 12: 'twelve', 14: 'fourteen', 20: 'twenty', 30: 'thirty', 32: 'thirty-two', 60: 'sixty'}
def form(s, key):
    f = FORMS[key]; W, H = round(PW * s), round(PH * s)
    st = dict(fg='#f3ecdd', fg2='#a59c8c', ink='#141210', ground=f['pal'][1], mirror=f['pal'][3], wire='#f6ead7')
    pos, faces = Pk.polyhedra(key)[key]; V, F = Pk.caps(pos, faces)
    if f['pole'] == 'f': pole = F[0, :3]
    elif f['pole'] == 'v': pole = V[0, :3]
    else: pole = (pos[faces[0][0]] + pos[faces[0][1]]) / 2
    R = Pk.rotation_to_pole(pole / np.linalg.norm(pole))
    TH = 380.0                                  # the tiling fills the sheet down to here, mm
    k = 4 * Px.QL / W * f['lam']
    ids = tiling(W, round(TH * s), lambda X, Y: ((X - W / 2) + 1j * (TH * s / 2 - Y)) * k, V, F, R)
    col = np.empty((H, W, 3), np.float32); col[:] = np.array(K.rgb(f['bg'])) * 255
    col[:round(TH * s)] = paint(ids, f['pal'], st['ink'], 0.3 * s)
    surf = to_surface(col); ctx = cairo.Context(surf)
    Rv = PD.view(*f.get('view', (0.5, 0.42)))
    PD.draw(ctx, pos, faces, 79 * s, 446 * s, 100 * s, SIDES, ink=st['ink'], lw=0.35 * s, R=Rv, shade=0.4)
    gr = 29.0; gy = 396 + gr; gr = gr / max(1.0, np.linalg.norm(pos, axis=1).max() / 1.3)
    globe(ctx, 189 * s, gy * s, gr * s, Rv, pos, faces, V, F, f['pal'], st['ink'], 0.22 * s, 'caps', st)
    globe(ctx, 312 * s, gy * s, gr * s, Rv, pos, faces, V, F, f['pal'], st['ink'], 0.22 * s, 'full', st)
    nv, nf = len(pos), len(faces); ne = nv + nf - 2
    w = lambda n: WORDS.get(n, str(n))
    body = f'''
<div class="abs" style="left:24mm;bottom:20mm;width:126mm"><h1>{f['title']}</h1><p class="lead">A solid, the circles it marks on a ball, and the tiling they unfold into.</p></div>
<div class="abs tx" style="left:226mm;top:398mm;width:50mm"><h3>1 · The circles</h3><p>The {f['name']}: {f['how']}. It has {nv} corners, {ne} edges and {nf} faces.</p></div>
<div class="abs tx" style="left:349mm;top:398mm;width:50mm"><h3>2 · The reflections</h3><p>Each face circle is a mirror. The picture above is this ball, unfolded.</p></div>
<div class="abs tx" style="left:160mm;top:462mm;width:113mm"><p>Imagine a ball inside the solid, just big enough for every edge to touch it. Seen from a corner, the ball’s horizon is a circle. That gives {w(nv)} circles, one for each corner, and two of them touch wherever an edge touches the ball. Each face cuts the ball in one more circle, drawn as a fine line, {w(nf)} in all. They cross the corner circles at right angles.</p>
<p>A circle on a ball works as a mirror. It swaps its inside with its outside and turns circles into circles. Reflect the {w(nv)} corner circles in the {w(nf)} face circles, then reflect the images, and keep going. Each step puts smaller circles into the gaps, and no two overlap.</p></div>
<div class="abs tx" style="left:283mm;top:462mm;width:113mm"><p>The part the circles never cover is a thin web, which mathematicians call a <i>limit set</i>. For the tetrahedron it is the Apollonian gasket, known since antiquity. Other solids give other patterns.</p>
<h3>The tiling</h3><p>A map projection invented by Charles Sanders Peirce in 1879, for maps of the Earth, unfolds a ball into a square and keeps angles true. The squares fit edge to edge, so the pattern repeats across the sheet. Disks are coloured by their size, from pale to dark, and the solid’s faces by their number of sides.</p></div>
<div class="abs sm" style="left:24mm;right:24mm;bottom:9mm;display:flex;justify-content:space-between"><span>Polyhedra &amp; Limit Sets</span><span>Andreas Faust · asfaust.github.io/art</span></div>'''
    css = f"h1 {{ font-size: {56 if '<br>' not in f['title'] else 50}pt; }} .lead {{ font-size: 14pt; margin-top: 5mm; max-width: 110mm; }}"
    return surf, html, st, body, css, 'h2-' + f['name'].lower().replace(' ', '-')

if __name__ == '__main__':
    a = sys.argv[1:]; dpi = 100
    if a and a[0] == '--dpi': dpi = int(a[1]); a = a[2:]
    s = dpi / 25.4
    out = ROOT if dpi >= 300 else os.path.join(ROOT, 'work'); work = os.path.join(ROOT, 'work'); os.makedirs(work, exist_ok=True)
    for job in a:
        surf, mk, st, body, css, slug = family(s) if job == 'family' else form(s, job.split(':')[1])
        png = os.path.join(work, slug + '.png'); surf.write_to_png(png)
        hf = os.path.join(work, slug + '.html'); open(hf, 'w').write(mk(png, st, body, css))
        pdf = os.path.join(out, slug + (('-A3' if slug in ('h2-cuboctahedron', 'h2-tetrahedron') else '-A2') if dpi >= 300 else '') + '.pdf'); S.pdf(hf, pdf)
        subprocess.run(['pdftoppm', '-r', '60', '-png', '-singlefile', pdf, os.path.join(work, slug + '-preview')], check=True)
        print(slug, '->', pdf, flush=True)
