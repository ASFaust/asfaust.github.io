// The morph strip (poster C8, docs/posters.md): a polyhedron cut by its dual's planes, deeper and
// deeper, from the polyhedron X through its truncation and rectification (aX) to the dual dX, as
// one continuous family. For a canonical polyhedron (every edge touching the unit sphere, at its
// midpoint m), the polar dual's face planes v·x = 1 pass exactly through the edge midpoints round
// v (v·m = 1, since the edge is tangent at m). So, with t from 0 to 1:
//   t ≤ ½: X's face planes stay; the plane for each vertex v moves from v (no cut) in to the edge
//          midpoints (offset |v| to 1/|v| along v/|v|): X, tX-like, aX;
//   t ≥ ½: those stay at the midpoints; X's face planes move out from their place to the dual's
//          vertices (offset h to 1/h): aX, then the truncated dual, then dX.
// The shape is the intersection of all those half-spaces: its corners are the points where three
// planes meet inside all the others, and hull.js turns them into faces. Faces from X's planes are
// tagged 0, from the vertices' planes 1, so "colour by origin" shows the two kinds.

import { Polyhedron } from '../graph/mesh.js';
import { hull } from '../graph/hull.js';

const MERGE = 2e-3;

export function planesAt(P, t) {
  const planes = [], pos = P.pos;
  const V = i => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  const lerp = (a, b, u) => a + (b - a) * Math.min(1, Math.max(0, u));
  for (const f of P.faces) {
    // Newell's normal and the face's distance from the centre
    const n = [0, 0, 0], c = [0, 0, 0];
    f.forEach((a, k) => {
      const p = V(a), q = V(f[(k + 1) % f.length]);
      n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]);
      for (let j = 0; j < 3; j++) c[j] += p[j] / f.length;
    });
    const l = Math.hypot(...n), u = n.map(x => x / l), h = u[0] * c[0] + u[1] * c[1] + u[2] * c[2];
    planes.push({ n: u, d: lerp(h, 1 / h, 2 * t - 1), tag: 0 });
  }
  for (let i = 0; i < P.nv; i++) {
    const v = V(i), r = Math.hypot(...v);
    planes.push({ n: v.map(x => x / r), d: lerp(r, 1 / r, 2 * t), tag: 1 });
  }
  return planes;
}

// the corners of the intersection of the half-spaces n·x ≤ d
function corners(planes) {
  const pts = [];
  const det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) for (let k = j + 1; k < planes.length; k++) {
    const A = planes[i], B = planes[j], C = planes[k], D = det(A.n, B.n, C.n);
    if (Math.abs(D) < 1e-9) continue;
    // Cramer's rule
    const x = [0, 1, 2].map(m => {
      const rows = [A, B, C].map(p => p.n.slice());
      rows.forEach((r, q) => { r[m] = [A.d, B.d, C.d][q]; });
      return det(...rows) / D;
    });
    if (planes.every(p => p.n[0] * x[0] + p.n[1] * x[1] + p.n[2] * x[2] <= p.d + MERGE)) {
      // corners closer than MERGE are one: where four planes meet (at t = ½, at every edge
      // midpoint) the canonical shape's last digits would otherwise make slivers
      if (!pts.some(q => Math.hypot(q[0] - x[0], q[1] - x[1], q[2] - x[2]) < MERGE)) pts.push(x);
    }
  }
  return pts;
}

// The morph at t as a polyhedron, its faces tagged by where their planes came from.
export function morph(P, t) {
  const planes = planesAt(P, t), pts = corners(planes);
  const H = hull(pts), pos = Float64Array.from(H.pos.flat());
  const ftags = new Int32Array(H.faces.length);
  H.faces.forEach((f, fi) => {
    const c = [0, 0, 0];
    for (const a of f) for (let j = 0; j < 3; j++) c[j] += pos[3 * a + j] / f.length;
    // the plane the face lies in: the one its centre is on, with the outward normal closest
    let best = 0, bestErr = Infinity;
    planes.forEach(p => {
      const e = Math.abs(p.n[0] * c[0] + p.n[1] * c[1] + p.n[2] * c[2] - p.d);
      if (e < bestErr) { bestErr = e; best = p.tag; }
    });
    ftags[fi] = best;
  });
  return new Polyhedron(H.faces, pos, ftags, null, 2);
}
