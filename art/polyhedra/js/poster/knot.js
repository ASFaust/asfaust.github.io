// The knot poster (docs/posters.md, C9): one shape travelling round a torus knot (the trefoil by
// default) while it is cut down to its dual and back (morph.js) and turns, drawn as an echo
// (render/echo.js): the frames laid over each other. A knot crosses itself, so the frames are
// laid farthest first, whatever their order in time: where the path passes in front of itself,
// the near strand covers the far one, as an object would.

import * as THREE from 'three';
import { echo } from '../render/echo.js';

// a point of the (p, q) torus knot at angle a, about 3 across: the trefoil is (2, 3); z towards
// the viewer
export function knotPoint(p, q, a) {
  const r = 2 + Math.cos(q * a);
  return [r * Math.cos(p * a), r * Math.sin(p * a), -Math.sin(q * a)];
}

// cells: the frames' shapes, from the poster worker; P: the poster's settings. Returns a PNG blob.
export async function knotEcho(viewer, cells, P, { size, background, palette, onProgress }) {
  const n = cells.length, k = P.scale;
  const pts = cells.map((_, i) => knotPoint(P.p, P.q, 2 * Math.PI * i / n).map(v => v * k));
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
