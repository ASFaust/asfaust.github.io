"""Circle packings of polyhedra. A canonical polyhedron (edges tangent to the unit sphere) gives two
families of circles on the sphere: one round each vertex (its horizon) and one in each face (where the
face's plane cuts the sphere). Circles of neighbouring vertices touch, and face circles cross them at
right angles. Reflecting the vertex circles in the face circles, again and again, fills the gaps
between them: the limit set of that reflection group is a gasket that belongs to the polyhedron.
The tetrahedron gives the Apollonian gasket."""
import json, subprocess, os, math
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))

def polyhedra(*names):
    d = json.loads(subprocess.run(['node', os.path.join(HERE, 'poly.mjs'), *names], check=True, capture_output=True, text=True).stdout)
    return {k: (np.array(v['pos'], dtype=float).reshape(-1, 3), v['faces']) for k, v in d.items()}

# a circle on the sphere, the cap n·x >= c, as the vector (n, c)/sqrt(1 - c²), of Lorentz length 1
def caps(pos, faces):
    d = np.linalg.norm(pos, axis=1)
    V = np.c_[pos / d[:, None], 1 / d] / np.sqrt(1 - 1 / d ** 2)[:, None]
    F = []
    for f in faces:
        p = pos[f]; m = np.cross(p[1] - p[0], p[2] - p[0]); m /= np.linalg.norm(m); h = m @ p[0]
        if h < 0: m, h = -m, -h
        F.append(np.r_[m, h] / math.sqrt(1 - h * h))
    return V, np.array(F)

def lor(a, b): return a[..., :3] @ b[:3] - a[..., 3] * b[3]

def orbit(seeds, gens, rmin=0.004, maxn=400000):
    """the seeds reflected in the generator circles: circles (n×4), generation, index of the seed"""
    S = [seeds]; G = [np.zeros(len(seeds), int)]; I = [np.arange(len(seeds))]
    cur, last, idx = seeds, -np.ones(len(seeds), int), np.arange(len(seeds)); gen = 0; total = len(seeds)
    while len(cur) and total < maxn:
        gen += 1; nxt, nl, ni = [], [], []
        for j, f in enumerate(gens):
            p = lor(cur, f)
            ok = (last != j) & (p < -1 + 1e-7)          # outside that circle: its image is new
            if not ok.any(): continue
            c = cur[ok] - 2 * p[ok, None] * f[None, :]
            big = np.arctan2(1, c[:, 3]) > rmin
            nxt.append(c[big]); nl.append(np.full(big.sum(), j)); ni.append(idx[ok][big])
        if not nxt: break
        cur, last, idx = np.concatenate(nxt), np.concatenate(nl), np.concatenate(ni)
        S.append(cur); G.append(np.full(len(cur), gen)); I.append(idx); total += len(cur)
    return np.concatenate(S), np.concatenate(G), np.concatenate(I)

def rotation_to_pole(n):
    """rotation taking the unit vector n to the north pole"""
    z = np.array([0, 0, 1.0]); v = np.cross(n, z); s = np.linalg.norm(v); c = n @ z
    if s < 1e-12: return np.eye(3) if c > 0 else np.diag([1, -1, -1.0])
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K * ((1 - c) / s ** 2)

def stereo(S, R=np.eye(3)):
    """circles in the plane under stereographic projection from the north pole (after the rotation R):
    centre x, y, radius, and whether the disk is the outside of that circle"""
    n = S[:, :3] @ R.T; c = S[:, 3]
    # S = (n̂, cos ρ)/sin ρ, so the circle is n·x = c and n·n − c² = 1
    den = c - n[:, 2]
    return n[:, 0] / den, n[:, 1] / den, 1 / np.abs(den), den < 0
