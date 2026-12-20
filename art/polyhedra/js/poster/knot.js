// The knot poster (docs/posters.md, C9): one shape travelling round a torus knot (the trefoil by
// default) while it is cut down to its dual and back (morph.js) and turns, drawn as an echo
// (render/echo.js): the frames laid over each other. A knot crosses itself, so the frames are
// laid farthest first, whatever their order in time: where the path passes in front of itself,
// the near strand covers the far one, as an object would.

import * as THREE from 'three';
import { echo } from '../render/echo.js';

// a point of the (p, q) torus knot at angle a, about 3 across; z towards the viewer. The trefoil
// (2, 3) takes its classic curve instead, rounder lobes and no pinch (the usual picture of it)
export function knotPoint(p, q, a) {
  if (p === 2 && q === 3) return [Math.sin(a) + 2 * Math.sin(2 * a), Math.cos(a) - 2 * Math.cos(2 * a), -Math.sin(3 * a)];
  const r = 2 + Math.cos(q * a);
  return [r * Math.cos(p * a), r * Math.sin(p * a), -Math.sin(q * a)];
}

// n points evenly spaced along the knot (by length, not by angle: the curve runs faster in some
// places), turned in the picture so that a lobe points straight up
export function knotPoints(p, q, n) {
  const fine = 4096, pts = [], along = [0];
  for (let i = 0; i <= fine; i++) pts.push(knotPoint(p, q, 2 * Math.PI * i / fine));
  for (let i = 1; i <= fine; i++) along.push(along[i - 1] + Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])));
  // the lobe: the point farthest out in the picture
  let tip = 0;
  pts.forEach((pt, i) => { if (Math.hypot(pt[0], pt[1]) > Math.hypot(pts[tip][0], pts[tip][1])) tip = i; });
  const turn = Math.PI / 2 - Math.atan2(pts[tip][1], pts[tip][0]), c = Math.cos(turn), sn = Math.sin(turn);
  // The loop starts and ends under a crossing, where the strand passing over hides the seam: the
  // deepest point that another stretch of the curve (not its neighbours) passes over in the picture
  const L = along[fine];
  let start = 0, deepest = Infinity;
  for (let i = 0; i < fine; i += 4) {
    for (let j = 0; j < fine; j += 4) {
      const gap = Math.abs(along[i] - along[j]);
      if (Math.min(gap, L - gap) < L * 0.1) continue;
      if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < 0.05 && pts[i][2] < pts[j][2] && pts[i][2] < deepest) { deepest = pts[i][2]; start = i; }
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const want = (along[start] + L * i / n) % L;
    let j = 0;
    while (along[j + 1] < want) j++;
    const f = (want - along[j]) / (along[j + 1] - along[j] || 1);
    const [x, y, z] = pts[j].map((v, k) => v + f * (pts[j + 1][k] - v));
    out.push([c * x - sn * y, sn * x + c * y, z]);
  }
  // centred in the picture by its extent (a lobe up makes it top-heavy round its centre)
  for (const k of [0, 1]) {
    const mid = (Math.max(...out.map(pt => pt[k])) + Math.min(...out.map(pt => pt[k]))) / 2;
    for (const pt of out) pt[k] -= mid;
  }
  return out;
}

// cells: the frames' shapes, from the poster worker; P: the poster's settings. Returns a PNG blob.
export async function knotEcho(viewer, cells, P, { size, background, palette, onProgress }) {
  const n = cells.length, k = P.scale;
  const pts = knotPoints(P.p, P.q, n).map(pt => pt.map(v => v * k));
  // farthest first
  const order = pts.map((pt, i) => [pt[2], i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  const reach = Math.max(...pts.map(pt => Math.hypot(pt[0], pt[1])));
  const zoom = viewer.zoom, free = viewer.free.clone(), axis = new THREE.Vector3(1, 1, 0.3).normalize();
  viewer.set({ orient: 'free' });
  viewer.zoom = (reach + 1.1) / 1.05;
  viewer.reach = reach + 2;
  try {
    return await echo(viewer, {
      size, count: n, blend: 'over', opacity: P.opacity, background,
      frame: i => {
        const j = order[i], c = cells[j];
        viewer.group.position.set(0, 0, 0);
        viewer.setMesh({ ...c.mesh, pos: c.pos });
        if (palette) viewer.set({ palette: palette(viewer) });
        // whole turns round the loop, so it closes
        viewer.free.copy(free).premultiply(new THREE.Quaternion().setFromAxisAngle(axis, 2 * Math.PI * P.spin * j / n));
        viewer.orient();
        viewer.placeCamera(1);
        const right = new THREE.Vector3().setFromMatrixColumn(viewer.camera.matrixWorld, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(viewer.camera.matrixWorld, 1);
        const towards = new THREE.Vector3().setFromMatrixColumn(viewer.camera.matrixWorld, 2);
        const [x, y, z] = pts[j];
        viewer.group.position.addScaledVector(right, x).addScaledVector(up, y).addScaledVector(towards, z);
      },
      onProgress,
    });
  } finally {
    viewer.zoom = zoom; viewer.reach = 0;
    viewer.group.position.set(0, 0, 0);
    viewer.free.copy(free);
    viewer.orient();
  }
}
