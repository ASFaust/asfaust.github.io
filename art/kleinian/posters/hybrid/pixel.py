"""Per-pixel pictures of a polyhedron's gasket: every pixel is carried into the fundamental region of
the reflection group (outside all face circles), counting the reflections. Planes: Peirce's quincuncial
tiling (z = sl(u), the lemniscate sine, which is doubly periodic, so the tiling comes by itself) or the
stereographic plane."""
import math, numpy as np
from scipy.special import ellipj
QL = 1.3110287771460599

def sl(u):
    """lemniscate sine of complex u: sl(u) = sd(√2·u | ½)/√2. Maps the diamond |x|+|y| <= QL onto the unit disk."""
    x, y = math.sqrt(2) * u.real, math.sqrt(2) * u.imag
    s, c, d, _ = ellipj(x, 0.5); s1, c1, d1, _ = ellipj(y, 0.5)
    den = c1 * c1 + 0.5 * s * s * s1 * s1
    sn = (s * d1 + 1j * c * d * s1 * c1) / den
    dn = (d * c1 * d1 - 1j * 0.5 * s * c * s1) / den
    return sn / dn / math.sqrt(2)

def sphere(z):
    """inverse stereographic projection (from the north pole... here: z = 0 is the north pole, ∞ the south)"""
    m = np.abs(z) ** 2
    return np.stack([2 * z.real / (1 + m), 2 * z.imag / (1 + m), (1 - m) / (1 + m)], axis=-1)

def reduce(x, gens, maxit=80):
    """x: N×3 points of the sphere. Reflect each in the generator circle it lies inside until it lies in none.
    Returns the end points, the number of reflections (maxit if it never ended), and a number naming the word."""
    X = np.c_[x, np.ones(len(x))]
    n = np.zeros(len(x), np.int32); word = np.zeros(len(x), np.int64)
    live = np.arange(len(x)); G = gens.copy(); G[:, 3] *= -1   # so that X @ G.T is the Lorentz product
    for it in range(maxit):
        Xl = X[live]
        P = Xl @ G.T
        j = P.argmax(1); p = P[np.arange(len(live)), j]
        ins = p > 1e-9
        if not ins.any(): break
        live = live[ins]; j = j[ins]; p = p[ins]
        Xn = Xl[ins] - 2 * p[:, None] * gens[j]
        X[live] = Xn / Xn[:, 3:4]
        n[live] += 1; word[live] = (word[live] * 1000003 + j + 1) % 2305843009213693951
    else:
        n[live] = maxit
    return X[:, :3], n, word

def grid(W, H, scale, cx=0.0, cy=0.0):
    """complex coordinates of the pixel centres: scale = units per pixel, centre of the sheet at cx + i·cy"""
    xs = (np.arange(W) + 0.5 - W / 2) * scale + cx; ys = (H / 2 - np.arange(H) - 0.5) * scale + cy
    return xs[None, :] + 1j * ys[:, None]

def disks(x, V, F, maxit=80):
    """As reduce, but stops as soon as the point lies inside a vertex circle, so that every disk of the
    packing gets one name. Returns the number of reflections (maxit: on the limit set), the word, the vertex."""
    X = np.c_[x, np.ones(len(x))]
    n = np.zeros(len(x), np.int32); word = np.zeros(len(x), np.int64); vi = -np.ones(len(x), np.int32)
    live = np.arange(len(x)); Vm = V.copy(); Vm[:, 3] *= -1; Fm = F.copy(); Fm[:, 3] *= -1
    for it in range(maxit):
        if not len(live): break
        Xl = X[live]
        Pv = Xl @ Vm.T; i = Pv.argmax(1); inside = Pv[np.arange(len(live)), i] > 0
        vi[live[inside]] = i[inside]
        live = live[~inside]; Xl = Xl[~inside]
        if not len(live): break
        P = Xl @ Fm.T; j = P.argmax(1); p = P[np.arange(len(live)), j]
        Xn = Xl - 2 * p[:, None] * F[j]
        X[live] = Xn / Xn[:, 3:4]
        n[live] += 1; word[live] = (word[live] * 1000003 + j + 1) % 2305843009213693951
    n[live] = maxit
    return n, word, vi
