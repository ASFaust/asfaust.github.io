// The Export panel and the toolbar's picture buttons: Save PNG (as shown), RT (the path tracer in
// the view), Render & save PNG (again at the export size), the Blender scene (R22, R26), OBJ, STL.

import { obj, stl, download } from '../render/export.js';
import { blenderScene } from '../render/blender.js';
import { st, viewer } from './state.js';
import { stageBackground } from './look.js';
import { mesh, positions } from './realize.js';

const $ = id => document.getElementById(id);
const fileName = ext => `polyhedron-${st.text}.${ext}`;

export function bindExport() {
  // the poster page takes the look from this page's link (posters.md)
  const posterLink = document.getElementById('posterLink');
  posterLink.addEventListener('click', () => { posterLink.href = 'poster.html#lk=' + encodeURIComponent(location.href); });
  $('saveBtn').addEventListener('click', () => {
    $('canvas').toBlob(b => b && download(b, fileName('png')), 'image/png');
  });
  // RT: while on, the view path-traces the scene when it is still; the note says how far it has got
  $('rtToggle').addEventListener('change', async () => {
    const on = $('rtToggle').checked;
    $('traceNote').textContent = on ? 'loading the path tracer…' : '';
    await viewer.setTrace(on);
    viewer.setDenoise($('p-denoise').checked);
  });
  viewer.onTrace = n => { $('traceNote').textContent = viewer.tracing ? (n === null ? 'rendering when still' : `${n} samples`) : ''; };
  $('p-denoise').addEventListener('change', () => viewer.setDenoise($('p-denoise').checked));
  $('exportBtn').addEventListener('click', async () => {
    const want = +$('p-size').value, max = viewer.maxExport();
    const size = Math.min(want, max);
    const btn = $('exportBtn'), label = btn.textContent, samples = +$('p-samples').value;
    btn.disabled = true;
    try {
      const blob = await viewer.snapshot(size, $('p-transparent').checked ? null : stageBackground(), {
        samples, onProgress: n => { btn.textContent = `${n} / ${samples}`; },
      });
      if (blob) download(blob, fileName('png'));
      else alert('The browser could not make an image this large.');
      if (size < want) alert(`This graphics card renders at most ${max} × ${max}; saved at that size.`);
    } finally { btn.disabled = false; btn.textContent = label; }
  });
  // the faces as drawn: detached tiles (scaled as the view has them) or the polyhedron itself
  const solid = () => (viewer.tiles ? [viewer.shown, viewer.shownPos] : [mesh, positions]);
  $('objBtn').addEventListener('click', () => { if (mesh) download(obj(...solid(), st.text), fileName('obj')); });
  $('stlBtn').addEventListener('click', () => { if (mesh) download(stl(...solid()), fileName('stl')); });
  $('blendBtn').addEventListener('click', () => {
    if (!mesh) return;
    const py = blenderScene(viewer, {
      size: +$('p-size').value, samples: +$('p-samples').value, denoise: $('p-denoise').checked,
      transparent: $('p-transparent').checked, title: st.text,
    });
    download(new Blob([py], { type: 'text/x-python' }), fileName('py'));
  });
}
