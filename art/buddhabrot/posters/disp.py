# Display pipeline after art/buddhabrot/js/display.js (blur, scaling, clip, midtone, OKLab gradient, orbit-length colours)
import json, sys, numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image

GR = {
 'gray':'000000@0,ffffff@1','hot':'000000@0,b4140a@0.35,ffb928@0.7,ffffff@1','night':'04060b@0,1f2a40@0.3,7d88a0@0.65,f3eee6@1',
 'ice':'000000@0,0d2a4d@0.35,5b9bd5@0.7,f2f8ff@1','dusk':'000000@0,321239@0.35,b25653@0.7,e2d9e2@1',
 'aurora':'000000@0,0b3b3a@0.35,3fbf8f@0.7,effff0@1','gold':'000000@0,3d2606@0.35,c48a2c@0.7,fff4d6@1',
 'amethyst':'000000@0,2a1650@0.35,9a7ae0@0.7,f6f0ff@1','patina':'000000@0,0f3a46@0.4,d08850@0.78,fff6ea@1',
 'lapis':'000000@0,0f2350@0.35,c89b3c@0.75,fff6dc@1','sodium':'000000@0,1a1f5c@0.35,f08a30@0.75,fff4e0@1',
 'reef':'000000@0,0b3a4a@0.3,e06a50@0.65,ffe9a8@1','sunset':'000000@0,1b1446@0.25,9c2f6e@0.5,f08a4b@0.75,fff1c9@1',
 'ember-ice':'000000@0,3a0d05@0.3,c0502a@0.55,8fd0e8@0.85,ffffff@1',
}
def to_lin(v): v = np.asarray(v, float) / 255; return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def to_srgb(v): v = np.clip(v, 0, 1); return np.where(v <= 0.0031308, 12.92 * v, 1.055 * v ** (1 / 2.4) - 0.055)
M1 = np.array([[0.4122214708,0.5363325363,0.0514459929],[0.2119034982,0.6806995451,0.1073969566],[0.0883024619,0.2817188376,0.6299787005]])
M2 = np.array([[0.2104542553,0.7936177850,-0.0040720468],[1.9779984951,-2.4285922050,0.4505937099],[0.0259040371,0.7827717662,-0.8086757660]])
def oklab(rgb): return M2 @ np.cbrt(M1 @ to_lin(rgb))
def from_oklab(lab):
    lms = (np.linalg.inv(M2) @ lab.T).T ** 3
    return to_srgb((np.linalg.inv(M1) @ lms.T).T)
def lut(grad, n=4096):
    grad = GR.get(grad, grad)
    stops = sorted([(float(s.split('@')[1]), [int(s[i:i+2], 16) for i in (0, 2, 4)]) for s in grad.replace('#', '').split(',')])
    pos = np.array([s[0] for s in stops]); lab = np.array([oklab(s[1]) for s in stops])
    f = np.linspace(0, 1, n)
    return from_oklab(np.stack([np.interp(f, pos, lab[:, k]) for k in range(3)], 1)).astype(np.float32)   # n×3 in 0..1 sRGB

def load(prefix):
    m = json.load(open(prefix + '.json')); r = m['res']
    d = np.fromfile(prefix + '.f32', dtype=np.float32).reshape(m['bands'], r, r)
    return d, m

def crop(d, aspect=2 ** 0.5, orient='up', shift=0.0):
    """d: (bands, R, R) indexed [real, imag]. 'up': rows = real (head on top), portrait crop of the imag axis.
    'side': rows = imag (flipped so +imag is up), cols = real, portrait crop of the real axis; shift moves the crop (fraction of R)."""
    R = d.shape[1]; w = int(round(R / aspect)); o = int(round((R - w) / 2 + shift * R)); o = max(0, min(R - w, o))
    if orient == 'up': return d[:, :, o:o + w]
    if orient == 'down': return d[:, ::-1, o:o + w]
    return d[:, o:o + w, ::-1].transpose(0, 2, 1)

def unit(a, mode='equalize', root=2.5, blur=0.0):
    """value → brightness u in [0,1] as display.js mapper()."""
    if blur > 0: a = gaussian_filter(a, blur, mode='nearest')
    nz = a[a > 0]
    if nz.size == 0: return np.zeros_like(a)
    if mode == 'equalize':
        lv = np.unique(np.concatenate([np.linspace(0, 1, 2049), 1 - 10 ** (-2 - 4 * np.arange(257) / 256)]))
        sub = nz if nz.size < 4_000_000 else nz[:: nz.size // 4_000_000]
        q = np.quantile(sub, lv); q[-1] = nz.max()
        u = np.interp(a, q, lv).astype(np.float32); u[a <= 0] = 0
        return u
    med = np.median(nz if nz.size < 4_000_000 else nz[:: nz.size // 4_000_000])
    sc = (lambda v: np.log1p(v / med)) if mode == 'log' else (lambda v: v ** (1 / root)) if mode == 'nth root' else (lambda v: v)
    return np.clip(sc(a) / sc(a.max()), 0, 1).astype(np.float32)

def levels(u, lo=0.113, hi=1.0, mid=0.837):
    t = np.clip((u - lo) / max(hi - lo, 1e-6), 0, 1)
    return t ** (np.log(0.5) / np.log(mid))

def render(d, s):
    """d: cropped (bands, H, W); s: dict of display settings. Returns float RGB (H, W, 3) in sRGB 0..1."""
    blur = s.get('blur', 0.32) * max(d.shape[1:]) / 1000
    kw = dict(mode=s.get('scale', 'equalize'), root=s.get('root', 2.5), blur=blur)
    lv = dict(lo=s.get('lo', 0.113), hi=s.get('hi', 1.0), mid=s.get('mid', 0.837))
    if d.shape[0] == 3 and s.get('colour') == 'length':
        cols = [to_lin([int(c[i:i+2], 16) for i in (0, 2, 4)]) * s.get('exposure', 1.5) for c in s['bands']]
        acc = np.zeros(d.shape[1:], np.float32); lin = np.zeros(d.shape[1:] + (3,), np.float32)
        ref = None
        for k in range(3):
            acc = acc + d[k]
            t = levels(unit(acc, **kw), **lv).astype(np.float32)
            lin += t[..., None] * cols[k].astype(np.float32)
        return to_srgb(1 - np.exp(-lin)).astype(np.float32)
    a = d.sum(0)
    t = levels(unit(a, **kw), **lv)
    L = lut(s.get('gradient', 'gray'))
    return L[(t * (len(L) - 1) + 0.5).astype(np.int32)]

def save(rgb, path, quality=None):
    im = Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8))
    im.save(path, dpi=(300, 300)) if quality is None else im.save(path, quality=quality)
    return im

def sheet(tiles, path, cols=4, w=700):
    ims = [Image.fromarray((np.clip(t, 0, 1) * 255 + 0.5).astype(np.uint8)) for t in tiles]
    ims = [i.resize((w, round(i.height * w / i.width)), Image.LANCZOS) for i in ims]
    h = max(i.height for i in ims); rows = -(-len(ims) // cols)
    S = Image.new('RGB', (cols * w + (cols - 1) * 8, rows * h + (rows - 1) * 8), (40, 40, 40))
    for k, i in enumerate(ims): S.paste(i, ((k % cols) * (w + 8), (k // cols) * (h + 8)))
    S.save(path, quality=88)
