// Dragging turns the shape (or, in a symmetric view, moves the camera round it), a flick keeps it
// turning, wheel or pinch zooms, double-click resets the view.

import * as THREE from '../../vendor/three.module.min.js';

export function bindPointer(v) {
  const el = v.canvas;
  let pinch = 0, lastT = 0;
  el.addEventListener('pointerdown', e => {
    el.setPointerCapture(e.pointerId);
    v.pointers.set(e.pointerId, [e.clientX, e.clientY]);
    v.spinVel = null;
    el.parentElement.classList.add('dragging');
    lastT = e.timeStamp;
    if (v.pointers.size === 2) pinch = pinchDist(v);
  });
  el.addEventListener('pointermove', e => {
    const q = v.pointers.get(e.pointerId);
    if (!q) return;
    const dx = e.clientX - q[0], dy = e.clientY - q[1];
    v.pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (v.pointers.size === 2) {
      const d = pinchDist(v);
      if (pinch) v.setZoom(v.zoom * pinch / d);
      pinch = d;
      return;
    }
    const size = Math.min(el.clientWidth, el.clientHeight) || 1;
    // a symmetric view fixes the shape: dragging moves the camera round it instead
    if (v.view()) { v.orbit(-dx / size * 180, dy / size * 180, false); lastT = e.timeStamp; v.spinVel = null; return; }
    const angle = Math.hypot(dx, dy) / size * Math.PI;
    if (!angle) return;
    const axis = new THREE.Vector3(dy, dx, 0).normalize();
    v.rotate(axis, angle);
    const dt = Math.max(1, e.timeStamp - lastT);
    lastT = e.timeStamp;
    v.spinVel = [axis, angle / dt];
  });
  const up = e => {
    v.pointers.delete(e.pointerId);
    pinch = 0;
    if (!v.pointers.size) {
      el.parentElement.classList.remove('dragging');
      if (v.view()) v.orbit(0, 0, true);
      // keep turning only after a flick, not after holding still
      if (e.timeStamp - lastT > 60) v.spinVel = null;
    }
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', e => { e.preventDefault(); v.setZoom(v.zoom * Math.exp(e.deltaY * 0.001)); }, { passive: false });
  el.addEventListener('dblclick', () => v.resetView());
}

function pinchDist(v) {
  const [a, b] = [...v.pointers.values()];
  return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
}
