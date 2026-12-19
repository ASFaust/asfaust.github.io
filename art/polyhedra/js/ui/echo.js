// The Echo panel (posters C2, C3, docs/posters.md): a long exposure of the last optimizer run or
// of the shape turning, rendered by render/echo.js. The page records every position update of the
// last step that ran (from its start), so any optimizer click can be echoed afterwards; the
// settings are in the URL (keys x…), the recording is not (replaying the chain repeats it).

import * as THREE from '../../vendor/three.module.min.js';
import { st, viewer, writeHash } from './state.js';
import { stageBackground } from './look.js';
import { hooks, positions } from './realize.js';
import { echo } from '../render/echo.js';
import { oklchLinear } from '../render/colour.js';
import { download } from '../render/export.js';

const $ = id => document.getElementById(id);
const DEG = Math.PI / 180;
const MAX_RECORDED = 4000;
const PREVIEW = 720;

// ---------- recording ----------

let recorded = [], label = '';
hooks.started = (step, pos) => {
  recorded = pos ? [pos.slice()] : [];
  label = step?.opt || '';
  showRecording();
};
hooks.moved = pos => {
  if (recorded.length < MAX_RECORDED) recorded.push(pos.slice());
  else recorded[recorded.length - 1] = pos.slice();
  showRecording();
};

function showRecording() {
  const n = recorded.length;
  $('echo-recorded').textContent = n > 1 ? `Recorded: ${n} frames of the last step (${label}).` : 'Nothing recorded yet: run an optimizer (Realization), then come back.';
}

// A frame's shape as a unit: centred and scaled to mean radius 1, so that frames compare by how
// the shape changed, not by where the optimizer put it.
function normalised(p) {
  const n = p.length / 3, c = [0, 0, 0];
  for (let i = 0; i < p.length; i++) c[i % 3] += p[i] / n;
  let r = 0;
  for (let i = 0; i < p.length; i++) r += (p[i] - c[i % 3]) ** 2;
  r = Math.sqrt(r / n) || 1;
  return Float32Array.from(p, (x, i) => (x - c[i % 3]) / r);
}

// count indices into the recording: evenly in time, or evenly by how much the shape changed
function pick(count, spacing) {
  const n = recorded.length;
  if (spacing === 'time' || n < 3) return Array.from({ length: count }, (_, i) => Math.round(i * (n - 1) / Math.max(1, count - 1)));
  const units = recorded.map(normalised), along = [0];
  for (let i = 1; i < n; i++) {
    let d = 0;
    for (let k = 0; k < units[i].length; k++) d += (units[i][k] - units[i - 1][k]) ** 2;
    along.push(along[i - 1] + Math.sqrt(d));
  }
  const total = along[n - 1] || 1, out = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const want = total * i / Math.max(1, count - 1);
    while (j < n - 1 && along[j] < want) j++;
    out.push(j);
  }
  return out;
}

// the colour of a time t in [0, 1], as display (sRGB) values
const toDisplay = x => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const hueAt = t => oklchLinear(0.72, 0.16, st.echoHue + st.echoRange * t).map(toDisplay);

// ---------- rendering ----------

async function render(size) {
  const s = st, count = s.echoFrames;
  const run = s.echoSource === 'run';
  if (run && recorded.length < 2) { showRecording(); return null; }
  const idx = run ? pick(count, s.echoSpacing) : null;
  const o = viewer.opts, free = viewer.free.clone(), azim = o.azim, symmetric = !!viewer.view();
  const btns = [$('echo-preview'), $('echo-save')];
  btns.forEach(b => { b.disabled = true; });
  try {
    return await echo(viewer, {
      size, count,
      frame: i => {
        if (run) { viewer.setPositions(recorded[idx[i]]); return; }
        const a = s.echoAngle * i / count;
        // in a symmetric view the camera goes round, else the shape turns about the vertical
        if (symmetric) o.azim = azim + a;
        else { viewer.free.copy(free); viewer.rotate(new THREE.Vector3(0, 1, 0), a * DEG); }
      },
      blend: s.echoBlend, opacity: s.echoOpacity, gain: s.echoGain,
      tint: s.echoTint ? i => hueAt(i / Math.max(1, count - 1)) : null, tintAmount: s.echoStrength,
      mask: s.echoMask, lastOnTop: s.echoLast, background: stageBackground(),
      onProgress: n => { $('echo-note').textContent = `${n} / ${count} frames`; },
    });
  } finally {
    btns.forEach(b => { b.disabled = false; });
    $('echo-note').textContent = '';
    o.azim = azim;
    viewer.free.copy(free);
    viewer.orient();
    if (positions) viewer.setPositions(positions);
  }
}

// ---------- the panel ----------

const SLIDERS = [
  ['p-echoframes', 'echoFrames', v => String(v)],
  ['p-echoopacity', 'echoOpacity', v => v.toFixed(2)],
  // the gain on a log scale: from 0.005 to 2
  ['p-echogain', 'echoGain', v => v.toPrecision(2), p => +(0.005 * 400 ** p).toPrecision(3), v => Math.log(v / 0.005) / Math.log(400)],
  ['p-echohue', 'echoHue', v => v + '°'],
  ['p-echorange', 'echoRange', v => v + '°'],
  ['p-echostrength', 'echoStrength', v => v.toFixed(2)],
  ['p-echoangle', 'echoAngle', v => v + '°'],
];
const SELECTS = [['p-echospacing', 'echoSpacing'], ['p-echoblend', 'echoBlend'], ['p-echomask', 'echoMask']];
const SHOW = {
  run: s => s.echoSource === 'run',
  turn: s => s.echoSource === 'turn',
  opacity: s => s.echoBlend === 'over',
  gain: s => s.echoBlend === 'add' || s.echoBlend === 'difference',
  tint: s => s.echoTint,
};

export function showEcho() {
  const s = st;
  for (const el of document.querySelectorAll('[data-echo]')) el.classList.toggle('hidden', !SHOW[el.dataset.echo](s));
  for (const [id, key, fmt, , from] of SLIDERS) {
    $(id).value = from ? from(s[key]) : s[key];
    $('v' + id.slice(1)).textContent = fmt(s[key]);
  }
  for (const [id, key] of SELECTS) $(id).value = s[key];
  for (const b of $('p-echosource').children) b.setAttribute('aria-checked', b.dataset.v === s.echoSource);
  $('p-echotint').checked = s.echoTint;
  $('p-echolast').checked = s.echoLast;
  showRecording();
}

function changed() { showEcho(); writeHash(); }

export function bindEcho() {
  for (const [id, key, , to] of SLIDERS) $(id).addEventListener('input', () => { st[key] = to ? to(+$(id).value) : +$(id).value; changed(); });
  for (const [id, key] of SELECTS) $(id).addEventListener('input', () => { st[key] = $(id).value; changed(); });
  $('p-echosource').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.echoSource = b.dataset.v; changed(); } });
  $('p-echotint').addEventListener('input', () => { st.echoTint = $('p-echotint').checked; changed(); });
  $('p-echolast').addEventListener('input', () => { st.echoLast = $('p-echolast').checked; changed(); });
  $('echo-preview').addEventListener('click', async () => {
    const blob = await render(PREVIEW);
    if (!blob) return;
    const img = $('echo-image');
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(blob);
    img.classList.remove('hidden');
  });
  $('echo-save').addEventListener('click', async () => {
    const size = Math.min(+$('p-size').value, viewer.maxExport());
    const blob = await render(size);
    if (blob) download(blob, `polyhedron-${st.text}-echo.png`);
  });
}
