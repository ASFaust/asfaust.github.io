// The Echo panel (posters C2, C3, docs/posters.md): a long exposure of the last optimizer run, or
// of the shape turning, moving or growing, rendered by render/echo.js. The page records the last
// step that ran (from its start): while the panel is open, every round of it (the worker's fine
// mode), else every update the page draws. The settings are in the URL (keys x…), the recording
// is not (replaying the chain repeats it).

import * as THREE from '../../vendor/three.module.min.js';
import { st, viewer, writeHash } from './state.js';
import { stageBackground } from './look.js';
import { hooks, positions, setFine, replayLast } from './realize.js';
import { echo } from '../render/echo.js';
import { oklchLinear } from '../render/colour.js';
import { download } from '../render/export.js';

const $ = id => document.getElementById(id);
const DEG = Math.PI / 180;
const MAX_RECORDED = 4000;
const PREVIEW = matchMedia('(pointer: coarse) and (max-width: 900px)').matches ? 480 : 720;

// ---------- recording ----------

// Past MAX_RECORDED frames every other one is dropped and from then on only every stride-th kept,
// so a long run is kept whole at a coarser step.
let recorded = [], label = '', stride = 1, skipped = 0;
hooks.started = (step, pos) => {
  recorded = pos ? [pos.slice()] : [];
  label = step?.opt || '';
  stride = 1; skipped = 0;
  showRecording();
};
function keep(p) {
  if (++skipped < stride) return;
  skipped = 0;
  recorded.push(p);
  if (recorded.length >= MAX_RECORDED) { recorded = recorded.filter((_, i) => i % 2 === 0); stride *= 2; }
}
hooks.moved = (pos, trail) => {
  if (trail) for (const p of trail) keep(p);
  else keep(pos.slice());
  showRecording();
};

function showRecording() {
  const n = recorded.length;
  $('echo-recorded').textContent = n > 1 ? `Recorded: ${n} frames of the last step (${label}).` : 'Nothing recorded yet: run an optimizer (Realization), or run the last step again.';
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

// The frames' places in the recording, as fractional indices (a frame between two recorded ones is
// interpolated): evenly in time, or evenly by how much the shape changed. Optimizers move a lot in
// the first rounds and hardly at all near the end, so even in time bunches the frames at the end;
// even in change spreads them over the movement.
function pick(count, spacing) {
  const n = recorded.length, last = n - 1;
  if (spacing === 'time' || n < 3) return Array.from({ length: count }, (_, i) => i * last / Math.max(1, count - 1));
  const units = recorded.map(normalised), along = [0];
  for (let i = 1; i < n; i++) {
    let d = 0;
    for (let k = 0; k < units[i].length; k++) d += (units[i][k] - units[i - 1][k]) ** 2;
    along.push(along[i - 1] + Math.sqrt(d));
  }
  const total = along[last] || 1, out = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const want = total * i / Math.max(1, count - 1);
    while (j < last - 1 && along[j + 1] < want) j++;
    const span = along[j + 1] - along[j];
    out.push(Math.min(last, j + (span > 0 ? Math.min(1, Math.max(0, (want - along[j]) / span)) : 0)));
  }
  return out;
}

// the recording at a fractional index
function at(x) {
  const j = Math.min(recorded.length - 1, Math.floor(x)), f = x - j, a = recorded[j];
  if (f <= 0 || j + 1 >= recorded.length) return a;
  const b = recorded[j + 1], p = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) p[i] = a[i] + f * (b[i] - a[i]);
  return p;
}

// the colour of a time t in [0, 1], as display (sRGB) values
const toDisplay = x => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const hueAt = t => oklchLinear(0.72, 0.16, st.echoHue + st.echoRange * t).map(toDisplay);
// the duotone's colour at time t: straight from the one to the other, in display values
function duoAt(t) {
  const [a, b] = st.echoDuo.split('-').map(h => [0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16) / 255));
  return a.map((x, k) => x + (b[k] - x) * t);
}

// ---------- rendering ----------

// renders the echo at size (also for tests/echo.mjs); null when there is nothing to echo
export async function render(size) {
  // phones and other small touch screens: at most 300 frames (the ink blend sets its own exposure,
  // so fewer frames only make it a little coarser)
  const small = matchMedia('(pointer: coarse) and (max-width: 900px)').matches;
  const s = st, count = small ? Math.min(s.echoFrames, 300) : s.echoFrames;
  const run = s.echoSource === 'run';
  if (run && recorded.length < 2) { showRecording(); return null; }
  const idx = run ? pick(count, s.echoSpacing) : null;
  // the time of the i-th frame drawn
  const time = i => (s.echoReverse ? count - 1 - i : i) / Math.max(1, count - 1);
  const o = viewer.opts, free = viewer.free.clone(), azim = o.azim, zoom = viewer.zoom, symmetric = !!viewer.view();
  // moving and growing need room: the camera backs off so the whole path is in the picture
  if (s.echoSource === 'move') viewer.zoom = zoom * (1 + s.echoDist / 2);
  if (s.echoSource === 'scale') viewer.zoom = zoom * Math.max(1, s.echoScale);
  const btns = [$('echo-preview'), $('echo-save')];
  btns.forEach(b => { b.disabled = true; });
  try {
    return await echo(viewer, {
      size, count,
      frame: i => {
        // shrinking: each frame drawn a little smaller than the one before, the first the full
        // size, so the ones behind stick out round the ones in front (stickers)
        const shrink = s.echoShrink ** (i / Math.max(1, count - 1));
        // reversed, the end is drawn first and the start last (on top); the colours and the
        // weights stay with the time
        if (s.echoReverse) i = count - 1 - i;
        const t = i / Math.max(1, count - 1);
        viewer.group.scale.setScalar(1);
        if (run) { viewer.setPositions(at(idx[i])); viewer.group.scale.setScalar(shrink); return; }
        if (s.echoSource === 'turn') {
          const a = s.echoAngle * i / count;
          // in a symmetric view the camera goes round, else the shape turns about the vertical
          if (symmetric) o.azim = azim + a;
          else { viewer.free.copy(free); viewer.rotate(new THREE.Vector3(0, 1, 0), a * DEG); }
          return;
        }
        viewer.orient();
        if (s.echoSource === 'move') {
          // along a direction in the picture, centred on where the shape is
          viewer.placeCamera(1);
          const right = new THREE.Vector3().setFromMatrixColumn(viewer.camera.matrixWorld, 0);
          const up = new THREE.Vector3().setFromMatrixColumn(viewer.camera.matrixWorld, 1);
          const d = s.echoDist * (t - 0.5), a = s.echoDir * DEG;
          viewer.group.position.addScaledVector(right, d * Math.cos(a)).addScaledVector(up, d * Math.sin(a));
        } else {
          // from its size to echoScale times it, evenly in the logarithm (each step the same factor)
          viewer.group.scale.setScalar(s.echoScale ** t);
        }
      },
      // the first frames fainter: from echoFrom of the full weight at the start to all of it at the
      // end, along t^echoCurve (above 1, faint for longer)
      weight: s.echoFrom < 1 ? i => s.echoFrom + (1 - s.echoFrom) * (time(i)) ** s.echoCurve : null,
      blend: s.echoBlend, opacity: s.echoOpacity, gain: s.echoGain,
      tint: s.echoTint ? i => (s.echoDuo ? duoAt : hueAt)(time(i)) : null, tintAmount: s.echoStrength, tintMode: s.echoDuo ? 'colour' : 'hue',
      mask: s.echoMask, lastOnTop: s.echoLast, background: stageBackground(),
      onProgress: n => { $('echo-note').textContent = `${n} / ${count} frames`; },
    });
  } finally {
    btns.forEach(b => { b.disabled = false; });
    $('echo-note').textContent = '';
    o.azim = azim;
    viewer.zoom = zoom;
    viewer.group.scale.setScalar(1);
    viewer.free.copy(free);
    viewer.orient();
    if (positions) viewer.setPositions(positions);
  }
}

// ---------- the panel ----------

const SLIDERS = [
  // on a log scale, 2 to 2000: a print wants hundreds, so the frames' lines blend into a sheet
  ['p-echoframes', 'echoFrames', v => String(v), p => Math.round(2 * 1000 ** p), v => Math.log(v / 2) / Math.log(1000)],
  ['p-echoopacity', 'echoOpacity', v => v.toFixed(2)],
  // the brightness on a log scale, 1 in the middle: from 0.05 to 20 times the automatic exposure
  ['p-echogain', 'echoGain', v => '× ' + v.toPrecision(2), p => +(0.05 * 400 ** p).toPrecision(3), v => Math.log(v / 0.05) / Math.log(400)],
  ['p-echohue', 'echoHue', v => v + '°'],
  ['p-echorange', 'echoRange', v => v + '°'],
  ['p-echostrength', 'echoStrength', v => v.toFixed(2)],
  ['p-echoangle', 'echoAngle', v => v + '°'],
  // on a log scale, 0.01 to 1
  ['p-echoshrink', 'echoShrink', v => '× ' + v.toFixed(2)],
  ['p-echofrom', 'echoFrom', v => v.toPrecision(2), p => +(0.01 * 100 ** p).toPrecision(3), v => Math.log(v / 0.01) / Math.log(100)],
  ['p-echocurve', 'echoCurve', v => v.toFixed(2), p => +(0.25 * 16 ** p).toPrecision(3), v => Math.log(v / 0.25) / Math.log(16)],
  ['p-echodist', 'echoDist', v => v.toFixed(2)],
  ['p-echodir', 'echoDir', v => v + '°'],
  // the end size on a log scale: from 0.02 to 5 times
  ['p-echoscale', 'echoScale', v => '× ' + v.toPrecision(2), p => +(0.02 * 250 ** p).toPrecision(3), v => Math.log(v / 0.02) / Math.log(250)],
];
const SELECTS = [['p-echospacing', 'echoSpacing'], ['p-echoblend', 'echoBlend'], ['p-echomask', 'echoMask']];
const SHOW = {
  run: s => s.echoSource === 'run',
  turn: s => s.echoSource === 'turn',
  move: s => s.echoSource === 'move',
  scale: s => s.echoSource === 'scale',
  opacity: s => s.echoBlend === 'over',
  gain: s => ['add', 'difference', 'ink'].includes(s.echoBlend),
  weight: s => s.echoBlend !== 'lighten' && s.echoBlend !== 'darken' && s.echoBlend !== 'average',
  curve: s => s.echoFrom < 1 && s.echoBlend !== 'lighten' && s.echoBlend !== 'darken' && s.echoBlend !== 'average',
  tint: s => s.echoTint,
  duo: s => s.echoTint && !!s.echoDuo,
  hues: s => s.echoTint && !s.echoDuo,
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
  $('p-echorev').checked = s.echoReverse;
  $('p-echoduo').checked = !!s.echoDuo;
  if (s.echoDuo) { const [a, b] = s.echoDuo.split('-'); $('p-echoduo1').value = '#' + a; $('p-echoduo2').value = '#' + b; }
  showRecording();
}

function changed() { showEcho(); writeHash(); }

export function bindEcho() {
  for (const [id, key, , to] of SLIDERS) $(id).addEventListener('input', () => { st[key] = to ? to(+$(id).value) : +$(id).value; changed(); });
  for (const [id, key] of SELECTS) $(id).addEventListener('input', () => { st[key] = $(id).value; changed(); });
  $('p-echosource').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.echoSource = b.dataset.v; changed(); } });
  $('p-echotint').addEventListener('input', () => { st.echoTint = $('p-echotint').checked; changed(); });
  $('p-echolast').addEventListener('input', () => { st.echoLast = $('p-echolast').checked; changed(); });
  $('p-echorev').addEventListener('input', () => { st.echoReverse = $('p-echorev').checked; changed(); });
  // the two colours as one key, 'rrggbb-rrggbb'; off: empty, the hue ramp
  const duo = () => { st.echoDuo = $('p-echoduo').checked ? $('p-echoduo1').value.slice(1) + '-' + $('p-echoduo2').value.slice(1) : ''; changed(); };
  for (const id of ['p-echoduo', 'p-echoduo1', 'p-echoduo2']) $(id).addEventListener('input', duo);
  // every round recorded while the panel is open
  const panel = $('echo-panel');
  panel.addEventListener('toggle', () => setFine(panel.open));
  setFine(panel.open);
  $('echo-replay').addEventListener('click', () => { if (!replayLast()) $('echo-recorded').textContent = 'No step to run again (or one is running).'; });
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
