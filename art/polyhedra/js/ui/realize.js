// The Realization panel (unchanged in design: docs/ui.md): the worker that builds the shape and
// runs the chain of optimizers, the buttons, the list of steps, the mix, and Share.

import { OPTIMIZERS, INITS, INSTANT } from '../realize/pipeline.js';
import { TARGETS } from '../realize/faces.js';
import { SPECTRAL_MAX, MATRICES } from '../realize/spectral.js';
import { NUM, ONE, POINTED, weightsText, flagsText, message } from '../realize/chain.js';
import { SUBGROUPS } from '../graph/symmetry.js';
import { parse, describe } from '../graph/notation.js';
import { st, viewer, writeHash, hashText, MAX_STEPS } from './state.js';
import { showLook, showViews } from './look.js';

const $ = id => document.getElementById(id);
// the most edges the page will build; more makes the browser struggle
export const MAX_EDGES = 120000;
// set by other panels: parsed shows the seed and named shape of a parsed string (shape.js);
// started and moved see every step start and every position update (the echo records them)
export const hooks = { parsed: () => {}, started: () => {}, moved: () => {}, fine: false };
// every round's positions, for the echo (only while it is wanted: it is a lot of messages)
export function setFine(on) {
  hooks.fine = on;
  if (worker) worker.postMessage({ type: 'fine', on });
}


const workerURL = new URL('../realize/worker.js', import.meta.url);
let worker = null, job = 0;

const status = $('status'), bar = $('progress');
export let mesh = null;      // the last 'mesh' message, for the stats and the 3D files
export let positions = null; // the latest positions
let symmetry = null;  // the last 'symmetry' message

function showStatus(text) {
  status.textContent = text || '';
  status.style.display = text ? 'flex' : 'none';
}
function progress(x) {
  bar.style.width = (100 * x).toFixed(1) + '%';
  bar.parentElement.style.opacity = x > 0 && x < 1 ? 1 : 0;
}

// Every step gets an id, so the worker's reports can be matched to it.
let nextId = 1;
const withId = t => (t.id ? t : Object.assign(t, { id: nextId++ }));
const flagsNow = () => flagsText(($('p-whiten').checked ? 'w' : '') + ($('p-keep').checked ? '' : 'a'));
let running = null;   // the step the worker is running, or null
let err0 = null, stage0;

// Builds st.text and replays the chain of optimizers on it. A new run stops the one before.
export function run() {
  let parsed;
  try { parsed = parse(st.text); } catch (e) { return showError(e.message); }
  $('desc').textContent = describe(parsed);
  $('desc').classList.remove('bad');
  $('p-notation').classList.remove('bad');
  hooks.parsed(parsed);
  writeHash();

  if (worker) worker.terminate();
  stopShare();
  worker = new Worker(workerURL, { type: 'module' });
  if (hooks.fine) worker.postMessage({ type: 'fine', on: true });
  const id = ++job;
  const slow = setTimeout(() => { if (id === job && !mesh) showStatus('Building…'); }, 150);
  mesh = null;
  symmetry = null;
  setRunning(null);
  $('mode-note').textContent = '';
  showHistory();
  worker.onmessage = e => {
    if (id !== job) return;
    const m = e.data;
    if (m.type === 'stage') {
      if (status.style.display === 'flex') showStatus('Building: ' + m.text);
    } else if (m.type === 'mesh') {
      clearTimeout(slow);
      showStatus('');
      mesh = m; positions = m.pos;
      viewer.setMesh(m);
      showStats();
      showLook();
      if (!st.steps.length) $('mode-note').textContent = realizationNote(null, {});
    } else if (m.type === 'symmetry') {
      symmetry = m;
      viewer.setSymmetry(m);
      showViews(m.views);
      showStats();
      showLook();
    } else if (m.type === 'start') {
      setRunning(st.steps.find(t => t.id === m.id) || { id: m.id, opt: 'built' });
      hooks.started(running, positions);
      err0 = null;
      if (!INSTANT.includes(running.opt)) $('mode-note').textContent = LABEL[running.opt] + '…';
      else if (running.opt === 'spectral') $('mode-note').textContent = 'Computing the eigenvectors…';
    } else if (m.type === 'pos') {
      positions = m.pos;
      hooks.moved(positions, m.trail);
      showPositions();
      if (running && !INSTANT.includes(running.opt)) progress(progressOf(running.opt, m));
    } else if (m.type === 'done') {
      const t = st.steps.find(t => t.id === m.id);
      if (t) t.done = true;
      if (t && m.stopped) { t.it = m.it; writeHash(); }
      // the worker wraps the index round past the last start
      if (t && m.spectral?.index && m.spectral.index !== t.index) { t.index = m.spectral.index; writeHash(); }
      if (m.spectral?.index) $('p-spectral').value = m.spectral.index;
      if (m.spectral) $('spectral-count').textContent = m.spectral.count ? 'of ' + m.spectral.count : '';
      progress(1);
      $('mode-note').textContent = realizationNote(t, m);
      setRunning(null);
      showHistory();
      if (shareWanted && !running) startShare();
    } else if (m.type === 'restored') {
      progress(1);
      setRunning(null);
      const t = st.steps.at(-1);
      $('mode-note').textContent = t ? `Back to the shape after ${stepLabel(t)}.` : 'Back to the shape as built.';
      showHistory();
    } else if (m.type === 'error') {
      clearTimeout(slow);
      showStatus('');
      progress(1);
      setRunning(null);
      showError(m.message);
    }
  };
  worker.onerror = e => { e.preventDefault(); if (id === job) showError(e.message || 'The worker failed to start.'); };
  worker.postMessage({ type: 'build', text: st.text, maxEdges: MAX_EDGES, steps: st.steps.map(t => message(withId(t))) });
}

// how far along a step is, on a log scale from its first error to the goal
function progressOf(opt, m) {
  const [err, goal] = ['regular', 'star', 'affine', 'mean', 'stellate', 'edges', 'mix'].includes(opt) ? [Math.max(m.moved, 1e-12), 1e-8]
    : opt === 'readable' && m.err.stage === 'optimize' ? [Math.max(m.moved, 1e-12), 1e-6]
    : [Math.max(m.err.planar || 0, m.err.tangent || 0, 1e-12), 1e-6];
  // the readable optimizer changes what it measures when it starts optimizing
  if (err0 === null || m.err.stage !== stage0) { err0 = err; stage0 = m.err.stage; }
  return Math.min(0.99, Math.max(0.02, Math.log(err0 / err) / Math.log(err0 / goal)));
}

// The step a button asks for, from the fields and switches as they are now.
function stepNow(opt) {
  if (opt === 'random') return { opt, seed: 1 + Math.floor(Math.random() * 999999) };
  if (opt === 'symmetric') return { opt, seed: 1 + Math.floor(Math.random() * 999999), group: ONE($('p-subgroup').value, SUBGROUPS, 'all') };
  if (opt === 'shake') return { opt, seed: 1 + Math.floor(Math.random() * 999999), ...($('p-keep').checked ? {} : { flags: 'a' }) };
  if (opt === 'spectral') return { opt, index: Math.round(NUM($('p-spectral').value, 1, 9999, 1)), matrix: ONE($('p-matrix').value, MATRICES, 'adjacency') };
  if (opt === 'built') return { opt };
  const t = { opt };
  if (opt === 'regular') t.regularity = NUM($('p-regularity').value, 0, 1, 1);
  if (POINTED.includes(opt) || opt === 'mix') t.pointedness = NUM($('p-pointedness').value, 0, 0.5, 0.3);
  if (opt === 'mix') t.weights = Object.fromEntries(Object.entries(mixWeights).filter(([, w]) => w > 0));
  // stellate always whitens, and leaves the symmetry to the maths (pipeline.js)
  const flags = opt === 'stellate' ? undefined : flagsNow();
  if (flags) t.flags = flags;
  return t;
}
const sameStep = (a, b) => !!a && !!b && a.opt === b.opt && a.regularity === b.regularity && a.pointedness === b.pointedness
  && a.flags === b.flags && (a.opt !== 'mix' || weightsText(a) === weightsText(b));

// One button: an init starts the chain again; an optimizer runs from the current shape, or stops
// if it is the one running with the same settings; a shake moves the current shape a little.
// Runs the chain's last step again, live, from the shape before it (for the echo, which records
// only what runs live: a link replays its chain without sending the frames).
export function replayLast() {
  const steps = st.steps, last = steps.at(-1);
  if (!worker || !mesh || !last || running) return false;
  const before = steps.at(-2);
  last.done = false;
  worker.postMessage({ type: 'replay', id: before ? before.id : 0, step: message(last) });
  return true;
}

export function optimize(opt) {
  if (!worker || !mesh) return;
  const t = stepNow(opt);
  if (opt === 'mix' && !Object.keys(t.weights).length) return;
  if (running && !INSTANT.includes(opt) && sameStep(running, t)) {
    worker.postMessage({ type: 'stop' });
    return;
  }
  if (INITS.includes(opt)) {
    withId(t);
    st.steps = opt === 'built' ? [] : [t];
    worker.postMessage({ type: 'run', step: message(t) });
  } else {
    const last = st.steps.at(-1);
    // the same optimizer again, after it finished, would only confirm where it is
    if (opt !== 'shake' && sameStep(last, t) && last.it === undefined) return;
    if (st.steps.length >= MAX_STEPS) { $('mode-note').textContent = `At most ${MAX_STEPS} steps in a row; go back in the list of steps, or an init starts again.`; return; }
    st.steps.push(withId(t));
    worker.postMessage({ type: 'run', step: message(t) });
  }
  writeHash();
  showHistory();
}

// Back to the shape after step t (null: as built), at once: the worker keeps the state after every
// step it finished. The steps after t are dropped.
function goBack(t) {
  if (!worker || !mesh) return;
  const i = t ? st.steps.indexOf(t) : -1;
  if (t && !t.done) { if (running === t) worker.postMessage({ type: 'stop' }); return; }
  if (i === st.steps.length - 1 && !running) return;
  st.steps = st.steps.slice(0, i + 1);
  worker.postMessage({ type: 'goto', id: t ? t.id : 0 });
  writeHash();
  showHistory();
}

function setRunning(t) {
  running = t;
  for (const b of document.querySelectorAll('.opts button[data-opt]')) b.classList.toggle('running', !!t && b.dataset.opt === t.opt);
  showHistory();
}

const LABEL = {
  canonical: 'Canonical', readable: 'Readable', regular: 'Regular faces', star: 'Star faces', affine: 'Affine faces', mean: 'Face mean', flat: 'Flat faces',
  stellate: 'Stellate', edges: 'Equal edges', mix: 'Mix', shake: 'Shake', random: 'Random', symmetric: 'Symmetric random', spectral: 'Spectral', built: 'As built',
};
const MIX_LABEL = {
  flat: 'Flat', regular: 'Regular', star: 'Star', affine: 'Affine', stellate: 'Stellate', mean: 'Face mean', edges: 'Equal edges', tangent: 'Tangent edges', sphere: 'Sphere',
};
const FLAG = { c: 'centred', o: 'orthogonalised', n: 'normalised', w: 'whitened', a: 'no symmetry' };
function stepLabel(t) {
  return LABEL[t.opt] + (t.opt === 'regular' && t.regularity !== 1 ? ' ' + t.regularity : '')
    + (POINTED.includes(t.opt) && t.pointedness !== 0.3 ? ' ' + t.pointedness : '') + (t.opt === 'spectral' ? ` ${t.index} (${MATRIX[t.matrix || 'adjacency']})` : '') + (t.opt === 'symmetric' && t.group && t.group !== 'all' ? ' (' + $('p-subgroup').querySelector(`[value=${t.group}]`).textContent.toLowerCase() + ')' : '')
    + (t.opt === 'mix' ? ' ' + TARGETS.filter(k => t.weights[k] > 0).map(k => MIX_LABEL[k].toLowerCase() + ' ' + t.weights[k]).join(', ') : '')
    + (t.flags ? ', ' + [...t.flags].map(c => FLAG[c]).join(', ') : '')
    + (t.it !== undefined ? `, stopped at ${t.it.toLocaleString('en')}` : '');
}

// The chain as a row of buttons: each goes back to the shape after it.
function showHistory() {
  const box = $('history'), list = [];
  if (!INITS.includes(st.steps[0]?.opt)) list.push(null);
  list.push(...st.steps);
  box.replaceChildren(...list.map((t, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t ? stepLabel(t) : 'As built';
    b.classList.toggle('current', i === list.length - 1);
    b.classList.toggle('running', !!t && running === t);
    b.title = !t || t.done ? 'Go back to the shape after this step; the steps after it are dropped' : running === t ? 'Running: click to stop it here' : 'Not run yet';
    b.addEventListener('click', () => goBack(t));
    return b;
  }));
}

// The worker sends positions faster than a big shape can be redrawn; only the latest counts.
let posFrame = 0;
function showPositions() {
  if (posFrame) return;
  posFrame = requestAnimationFrame(() => { posFrame = 0; viewer.setPositions(positions); });
}

export function showError(msg) {
  $('desc').textContent = msg.charAt(0).toUpperCase() + msg.slice(1) + '.';
  $('desc').classList.add('bad');
  $('p-notation').classList.add('bad');
}

const sci = x => x.toExponential(0).replace('e-', '·10⁻').replace(/\d+$/, d => [...d].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join(''));
function realizationNote(t, m) {
  const { it, err } = m;
  if (t && t.opt === 'random') return 'Every vertex at a random point; the faces are tangled and bent. An optimizer brings order.';
  if (t && t.opt === 'symmetric') return `Random points averaged over ${m.group ? 'the symmetry group ' + m.group : 'the symmetries'}, so every copy of a vertex moved the same way; the optimizers after it keep that group and no more. Each click is a new seed.`;
  if (t && t.opt === 'shake') return 'Every vertex moved a little at random' + (t.flags?.includes('a') ? ', the symmetry broken.' : ', the same way in every symmetric copy, so the symmetry stays.') + ' The next optimizer starts from here.';
  if (t && t.opt === 'spectral') return spectralNote(m.spectral, t.matrix);
  if (!t || !err) return 'Vertices where the operators put them; faces need not be flat.';
  const rounds = `${it.toLocaleString('en')} rounds`;
  if (t.opt === 'mean') {
    const whitened = t.flags?.includes('o') && t.flags.includes('n');
    return `${t.it !== undefined || it >= 60000 ? 'Stopped' : 'Settled'} after ${rounds}.` + (whitened ? '' : ' Without Orthogonalise and Normalise the shape tends to flatten into a plane or a line.');
  }
  if (t.opt === 'stellate') {
    const d = Math.round(m.density ?? 1), whole = Math.abs((m.density ?? 1) - d) < 0.01;
    return `${t.it !== undefined || it >= 60000 ? 'Stopped' : 'Settled'} after ${rounds}; ` + (!whole ? `its faces are not flat (density ${m.density.toFixed(2)}).`
      : d > 1 ? `it winds ${d} times round its centre: a stellation. Star faces next makes the faces regular stars.`
      : 'it winds once round its centre: no stellation. Faces without a star polygon (triangles, squares, hexagons) give it nothing to work with.');
  }
  if (['regular', 'star', 'affine', 'edges', 'mix'].includes(t.opt)) {
    // a convex face has nothing of a star in it, so the star target cannot leave a convex shape
    const hint = t.opt === 'star' && err.spread > 0.01 ? ' Star faces needs a start that is stellated already: try the spectral layouts that wind more than once.' : '';
    return `${t.it !== undefined || it >= 60000 ? 'Stopped' : 'Settled'} after ${rounds}; the copies of a vertex disagree by up to ${err.spread.toFixed(3)} edge lengths.` + hint;
  }
  if (t.opt === 'readable') {
    const readable = `edges of a face differ by up to ${err.edge.toFixed(1)}×, and every corner turns at least ${Math.round(100 * err.turn)}% of a regular one`;
    if (!err.supported) return `This shape has vertices with more than three edges and faces that are not triangles, which the readable optimizer does not handle; it ran the canonical one instead (faces flat to ${sci(err.planar)}): ${readable}.`;
    if (err.stage === 'start') return `No convex start found after ${rounds}; this is the canonical iteration so far.`;
    return `${t.it !== undefined ? 'Stopped' : 'Done'} after ${rounds}: convex, faces exactly flat; ${readable}.`;
  }
  const ok = err.planar < 1e-6 && err.tangent < 1e-6;
  const what = t.opt === 'canonical'
    ? `faces flat to ${sci(err.planar)}, edges within ${sci(err.tangent)} of the sphere`
    : `faces flat to ${sci(err.planar)}`;
  return `${ok ? 'Done' : 'Stopped'} after ${rounds}: ${what}.`;
}

const POLYGON = { 3: 'triangle', 4: 'square', 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon', 9: 'nonagon', 10: 'decagon', 12: 'dodecagon' };
function showStats() {
  const m = mesh;
  // squares only in the canonical form of the cube; elsewhere four sides make a quadrilateral
  const name = (s, k) => (s === 4 ? 'quad' : POLYGON[s] || s + '-gon') + (k === 1 ? '' : 's');
  const faces = m.census.map(([s, k]) => `${k.toLocaleString('en')} ${name(s, k)}`).join(', ');
  const sym = symmetry ? ` · ${symmetry.group}, ${symmetry.order} symmetries` : '';
  $('stats').textContent = `${m.nv.toLocaleString('en')} vertices · ${m.ne.toLocaleString('en')} edges · ${m.nf.toLocaleString('en')} faces: ${faces}${sym}`;
  $('stats').title = $('stats').textContent;
}

const signed = x => (x < 0 ? '−' : '') + Math.abs(x).toFixed(3).replace(/\.?0+$/, '');
const MATRIX = { adjacency: 'adjacency', laplacian: 'Laplacian', vertexmean: 'vertex mean', facemean: 'face mean' };
const MATRIX_LONG = {
  adjacency: 'the adjacency matrix', laplacian: 'the Laplacian D − A',
  vertexmean: 'the vertex-mean matrix (each vertex to the mean of its neighbours)', facemean: 'the face-mean matrix (each vertex to the mean of its faces’ centres)',
};
function spectralNote(s, matrix = 'adjacency') {
  if (!s) return '';
  if (s.tooBig) return `Spectral starts need the eigenvectors of a matrix as large as the number of vertices; the page computes them for up to ${SPECTRAL_MAX.toLocaleString('en')} vertices.`;
  if (!s.count) return 'No layout from the eigenvectors shows every symmetry of this graph; the shape is unchanged.';
  const ev = s.values.map((v, i) => signed(v) + (s.dims[i] > 1 ? ` (${s.dims[i]} eigenvectors)` : '')).join(', ');
  const d = Math.round(s.density), whole = Math.abs(s.density - d) < 0.01;
  const wind = !whole ? `its faces are not flat (density ${s.density.toFixed(2)})`
    : d === 1 ? 'it winds once round its centre, as a convex shape does' : `it winds ${d} times round its centre: a stellation`;
  return `Layout ${s.index} of ${s.count}, from eigenvalue${s.values.length > 1 ? 's' : ''} ${ev} of ${MATRIX_LONG[matrix]}; symmetry ${s.group}; ${wind}. Change the number for the others.`;
}

// ---------- sharing ----------

// A link to share holds the chain, which button mashing fills with steps that undo each other. Share
// first lets a second worker look for a shorter chain that gives the same shape, up to rotation
// (pipeline.js, prune), then copies that link. A running step is stopped first, so that the link
// holds where it is.
let pruner = null, shareWanted = false;
function stopShare() {
  if (pruner) pruner.terminate();
  pruner = null;
  shareWanted = false;
}
export function share() {
  if (!mesh) return;
  stopShare();
  shareWanted = true;
  if (running) { worker.postMessage({ type: 'stop' }); $('share-note').textContent = 'Stopping the running step…'; return; }
  startShare();
}
function startShare() {
  shareWanted = false;
  const steps = st.steps.map(t => ({ ...t }));
  if (steps.length <= 1) return finishShare(steps, steps.length);
  pruner = new Worker(workerURL, { type: 'module' });
  $('share-note').textContent = 'Looking for a shorter chain that gives the same shape…';
  pruner.onmessage = e => {
    const m = e.data;
    if (m.type === 'stage') $('share-note').textContent = `Looking for a shorter chain that gives the same shape: ${m.text}…`;
    else if (m.type === 'pruned') { stopShare(); finishShare(steps.filter(t => m.keep.includes(t.id)), steps.length); }
    else if (m.type === 'error') { stopShare(); finishShare(steps, steps.length); }
  };
  pruner.postMessage({ type: 'prune', text: st.text, maxEdges: MAX_EDGES, steps: steps.map(message) });
}
async function finishShare(kept, total) {
  const url = location.origin + location.pathname + '#' + hashText({ ...st, steps: kept });
  const what = !kept.length ? 'the shape as built is the same' : kept.length < total ? `${kept.length} of the ${total} steps give the same shape` : 'every step counts';
  const note = $('share-note'), a = document.createElement('a');
  a.href = url; a.target = '_blank'; a.textContent = 'the link';
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ url, title: 'Conway polyhedra: ' + st.text });
    else await navigator.clipboard.writeText(url);
    note.replaceChildren(`Copied ${kept.length < total ? 'a shorter link' : 'the link'} (${what}): `, a, '.');
  } catch {
    note.replaceChildren(`Copy `, a, ` (${what}).`);
  }
}

// ---------- the mix ----------

// The weights of the mix as the sliders show them; only the targets in use have a slider.
export let mixWeights = {};
export function setMixWeights(w) { mixWeights = w; }
export function showMix() {
  const rows = TARGETS.filter(k => k in mixWeights).map(k => {
    const row = document.createElement('div'), name = document.createElement('span'), range = document.createElement('input');
    const value = document.createElement('span'), remove = document.createElement('button');
    row.className = 'mix-row';
    name.textContent = MIX_LABEL[k];
    range.type = 'range'; range.min = 0; range.max = 1; range.step = 0.05; range.value = mixWeights[k];
    range.setAttribute('aria-label', MIX_LABEL[k] + ' weight');
    value.textContent = (+mixWeights[k]).toFixed(2);
    range.addEventListener('input', () => { mixWeights[k] = +range.value; value.textContent = (+range.value).toFixed(2); });
    range.addEventListener('change', mixChanged);
    remove.type = 'button'; remove.textContent = '×'; remove.title = 'Take it out of the mix';
    remove.addEventListener('click', () => { delete mixWeights[k]; showMix(); mixChanged(); });
    row.append(name, range, value, remove);
    return row;
  });
  $('mix-rows').replaceChildren(...rows);
  $('mix-add').replaceChildren(...TARGETS.filter(k => !(k in mixWeights)).map(k => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = '+ ' + MIX_LABEL[k];
    b.addEventListener('click', () => { mixWeights[k] = 1; showMix(); mixChanged(); });
    return b;
  }));
}
// While a mix runs, or was the last step, a changed weight runs the new mix on from the shape
// as it is, so a slider can be played with; the step before is kept, stopped where it was.
function mixChanged() {
  const t = running || st.steps.at(-1);
  if (t?.opt === 'mix' && Object.values(mixWeights).some(w => w > 0)) optimize('mix');
}
// The weights that do what the last optimizer did, to start a mix from.
export function mixFromLast() {
  const t = st.steps.filter(t => !INSTANT.includes(t.opt)).at(-1);
  if (!t) return;
  const r = x => Math.round(20 * x) / 20;
  const w = t.opt === 'mix' ? { ...t.weights }
    : t.opt === 'regular' ? (t.regularity >= 1 ? { regular: 1 } : t.regularity <= 0 ? { flat: 1 } : { regular: r(t.regularity), flat: r(1 - t.regularity) })
    : t.opt === 'canonical' ? { tangent: 1, flat: 1 }
    : TARGETS.includes(t.opt) ? { [t.opt]: 1 } : null;
  if (!w) { $('mode-note').textContent = `${LABEL[t.opt]} has no counterpart in the mix.`; return; }
  mixWeights = w;
  if (t.pointedness !== undefined) $('p-pointedness').value = t.pointedness;
  showMix();
}

