"""Searches (cached) and drawing tools for the posters."""
import json, os, subprocess, hashlib, math
import numpy as np, cairo
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, 'out', 'work', 'cache')
QL = 1.3110287771460599

def search(**spec):
    """run the web app's depth-first search; returns info, seg (n×4 px), code"""
    os.makedirs(CACHE, exist_ok=True)
    key = hashlib.sha1(json.dumps(spec, sort_keys=True).encode()).hexdigest()[:16]
    base = os.path.join(CACHE, key)
    if not os.path.exists(base + '.json'):
        json.dump(spec, open(base + '.spec.json', 'w'))
        subprocess.run(['node', os.path.join(HERE, 'run.mjs'), base + '.spec.json', base], check=True, stdout=subprocess.DEVNULL)
    info = json.load(open(base + '.json'))
    seg = np.fromfile(base + '.seg', dtype=np.float32).reshape(-1, 4).astype(np.float64)
    code = np.fromfile(base + '.code', dtype=np.uint32)
    return info, seg, code

def rgb(c):
    if not isinstance(c, str): return tuple(c)
    c = c.lstrip('#'); return tuple(int(c[i:i+2], 16) / 255 for i in (0, 2, 4))

def ramp(stops, n, cyclic=False):
    st = [rgb(c) for c in stops] + ([rgb(stops[0])] if cyclic else [])
    out = []
    for i in range(n):
        t = (i / n if cyclic else i / max(1, n - 1)) * (len(st) - 1); j = min(len(st) - 2, int(t)); f = t - j
        out.append(tuple(st[j][q] + (st[j + 1][q] - st[j][q]) * f for q in range(3)))
    return out

# --- classes of segments -------------------------------------------------------------------------
def by_letter(code, depth=1):
    ln = code >> 18; sh = 2 * (depth - 1)
    return np.where(ln >= depth, (code >> sh) & 3, (code >> 16) & 3).astype(np.int32)
def by_level(code, n=32, gamma=1.0):
    ln = (code >> 18).astype(np.float64)
    t = np.log(ln + 1) / math.log(ln.max() + 1)
    return np.minimum(n - 1, (t ** gamma * n)).astype(np.int32)
def by_order(code, n=64, turns=1.0):
    t = (np.arange(len(code)) / len(code) * turns) % 1.0
    return np.minimum(n - 1, (t * n)).astype(np.int32)
def by_length(seg, n=32, lo=None, hi=None):
    L = np.log(np.hypot(seg[:, 2] - seg[:, 0], seg[:, 3] - seg[:, 1]) + 1e-9)
    lo = np.percentile(L, 2) if lo is None else lo; hi = np.percentile(L, 98) if hi is None else hi
    return np.clip((L - lo) / (hi - lo) * n, 0, n - 1).astype(np.int32)

# --- drawing --------------------------------------------------------------------------------------
def stroke(ctx, seg, lw):
    """add the segments as polylines and stroke with the current source"""
    ctx.set_line_width(lw); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    cx = cy = None; n = 0
    for x0, y0, x1, y1 in seg.tolist():
        if cx is None or abs(x0 - cx) > 0.01 or abs(y0 - cy) > 0.01: ctx.move_to(x0, y0)
        ctx.line_to(x1, y1); cx, cy = x1, y1; n += 1
        if n % 100000 == 0: ctx.stroke(); cx = None
    ctx.stroke()

def draw(ctx, seg, idx, colors, lw, alpha=1.0, order=None):
    for c in (order if order is not None else range(len(colors))):
        sel = seg[idx == c]
        if len(sel):
            ctx.set_source_rgba(*rgb(colors[c]), alpha); stroke(ctx, sel, lw)

def mask(seg, w, h, lw):
    """the lines as an A8 mask"""
    m = cairo.ImageSurface(cairo.FORMAT_A8, w, h)
    c = cairo.Context(m); c.set_source_rgba(0, 0, 0, 1); stroke(c, seg, lw)
    return m

def fill_path(ctx, seg, gap=None):
    """the whole curve as one closed polygon (the search goes once round it)"""
    pts = seg.tolist()
    ctx.move_to(pts[0][0], pts[0][1])
    for x0, y0, x1, y1 in pts: ctx.line_to(x1, y1)
    ctx.close_path()

def surf_array(s):
    """numpy view of an ARGB32/RGB24 surface (h, w, 4: b g r a) or A8 (h, w)"""
    s.flush()
    if s.get_format() == cairo.FORMAT_A8:
        return np.ndarray((s.get_height(), s.get_stride()), np.uint8, s.get_data())[:, :s.get_width()]
    return np.ndarray((s.get_height(), s.get_width(), 4), np.uint8, s.get_data())

def glow(surf, m, color, sigma, strength=1.0):
    """add a blurred copy of mask m in colour to the RGB surface (screen-like, additive)"""
    a = surf_array(m).astype(np.float32) / 255
    g = ndimage.gaussian_filter(a, sigma) * strength
    px = surf_array(surf)
    col = rgb(color)
    for ch, v in zip((2, 1, 0), col):
        px[:, :, ch] = np.clip(px[:, :, ch] + g * v * 255, 0, 255).astype(np.uint8)
    surf.mark_dirty()

def new(w, h, bg):
    s = cairo.ImageSurface(cairo.FORMAT_RGB24, w, h); c = cairo.Context(s)
    c.set_source_rgb(*rgb(bg)); c.paint()
    return s, c

def tile_stamp(ctx, tile, S, x0, y0, W, H):
    """paint (mask with the current source) the square tile, side S px, as Peirce's tiling over a W × H sheet.
    Tile (0,0) has its top left corner at (x0, y0); neighbours are turned by 180°."""
    i0 = math.floor(-x0 / S); i1 = math.ceil((W - x0) / S)
    j0 = math.floor(-y0 / S); j1 = math.ceil((H - y0) / S)
    src = ctx.get_source()
    for i in range(i0, i1):
        for j in range(j0, j1):
            ctx.save()
            ctx.translate(x0 + i * S, y0 + j * S)
            if (i + j) & 1: ctx.translate(S, S); ctx.rotate(math.pi)
            yield i, j
            ctx.restore()

def regions(m, thresh=96):
    """label the regions the lines (A8 mask) cut the sheet into; returns labels (0 = line), areas, centroids"""
    a = surf_array(m)
    lab, n = ndimage.label(a < thresh)
    area = np.bincount(lab.ravel(), minlength=n + 1).astype(np.float64); area[0] = 0
    return lab, area

def paint_regions(surf, lab, colors):
    """colors: (n+1, 3) floats 0..1 per label, NaN = leave"""
    px = surf_array(surf)
    c = np.asarray(colors)
    ok = ~np.isnan(c[:, 0])
    sel = ok[lab]
    for ch, q in zip((2, 1, 0), range(3)):
        v = (np.nan_to_num(c[:, q]) * 255).astype(np.uint8)[lab]
        px[:, :, ch][sel] = v[sel]
    surf.mark_dirty()

def lut(stops, t):
    """colours for values t in 0..1 (array) along the stops"""
    st = np.array([rgb(c) for c in stops]); x = np.clip(t, 0, 1) * (len(st) - 1)
    i = np.minimum(len(st) - 2, x.astype(int)); f = (x - i)[:, None]
    return st[i] * (1 - f) + st[i + 1] * f

def sides(seg, lab, w, h):
    """which side of the curve each region lies on: fraction of it inside the even-odd fill of the closed curve"""
    m = cairo.ImageSurface(cairo.FORMAT_A8, w, h); c = cairo.Context(m)
    fill_path(c, seg); c.set_fill_rule(cairo.FILL_RULE_EVEN_ODD); c.set_source_rgba(0, 0, 0, 1); c.fill()
    a = surf_array(m)
    n = int(lab.max()) + 1
    return np.bincount(lab.ravel(), weights=(a.ravel() > 127), minlength=n) / np.maximum(1, np.bincount(lab.ravel(), minlength=n))
