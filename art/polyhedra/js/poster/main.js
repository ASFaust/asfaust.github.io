// The poster page (poster.html; docs/posters.md, C4–C8). The settings live in the URL hash; "Make
// the poster" builds every shape in a worker (worker.js), draws each with one off-screen viewer in
// the look of a pasted link, and lays them out as an SVG (layout.js) at 300 dpi, saved as SVG or
// PNG.

import { Viewer } from '../render/viewer.js';
import { linearOf } from '../render/palettes.js';
import { readHash, sanitize } from '../ui/state.js';
import { viewerOptions, paletteOf, STAGES } from '../ui/options.js';
import { plan, arrange, svg, page, NAMES } from './layout.js';
import { knotEcho } from './knot.js';

const $ = id => document.getElementById(id);

// each kind's starting settings
const KINDS = {
  graph: { seed: 'C', ops: 'datk', depth: 2, layout: 'tree', dualLinks: true, title: 'Conway polyhedron operators', subtitle: '{ops}: the {seed} and where they take it' },
  duals: { shapes: 'T C D tT tC tO tD tI aC aD', title: 'Duals', subtitle: 'each polyhedron and its dual: faces become vertices, vertices faces' },
  table: { seeds: 'T C D', ops: '- d a t k e s', title: 'Conway polyhedron operators', subtitle: 'the Platonic solids under the operators' },
  spectral: { shape: 'tkD', count: 12, after: '', matrix: 'adjacency', title: 'Spectral starts', subtitle: 'the {shape}, placed by the eigenvectors of its adjacency matrix' },
  knot: { seed: 'T', frames: 60, p: 2, q: 3, cycles: 3, spin: 1, opacity: 0.85, scale: 3, curve: 'classic', blend: 'over', tint: 0, hue: 250, range: 360, title: 'The {seed} and its dual', subtitle: 'cut down to its dual and back, three times round a trefoil knot' },
  morph: { seed: 'C', frames: 9, title: 'From the {seed} to the {dual}', subtitle: 'cut by the dual’s planes, deeper and deeper' },
};
const COMMON = { kind: 'graph', paper: 'A2', landscape: false, theme: 'paper', cell: 768, rt: false, look: '', footer: '' };
// the URL keys: short, as on the main page
const KEYS = { kind: 'k', seed: 's', ops: 'o', depth: 'd', layout: 'l', dualLinks: 'dl', shapes: 'sh', seeds: 'ss', shape: 'p', count: 'n', after: 'af', matrix: 'mx', frames: 'f', curve: 'kc', blend: 'kb', tint: 'kt', hue: 'kh', range: 'kr', p: 'kp', q: 'kq', cycles: 'cy', spin: 'sp', opacity: 'op', scale: 'ks', paper: 'pa', landscape: 'ls', theme: 'th', cell: 'c', rt: 'rt', look: 'lk', title: 't', subtitle: 'st', footer: 'ft' };
const BOOL = ['dualLinks', 'landscape', 'rt'], NUMS = ['depth', 'count', 'frames', 'cell', 'tint', 'hue', 'range', 'p', 'q', 'cycles', 'spin', 'opacity', 'scale'];

let P = read();

function read() {
  const q = new URLSearchParams(location.hash.slice(1));
  const kind = KINDS[q.get('k')] ? q.get('k') : COMMON.kind;
  const p = { ...COMMON, ...KINDS[kind], kind };
  for (const [k, short] of Object.entries(KEYS)) {
    if (!q.has(short)) continue;
    const v = q.get(short);
    p[k] = BOOL.includes(k) ? v === '1' : NUMS.includes(k) ? +v : v;
  }
  return p;
}

function write() {
  const base = { ...COMMON, ...KINDS[P.kind] }, q = new URLSearchParams();
  q.set('k', P.kind);
  for (const [k, short] of Object.entries(KEYS)) {
    if (k === 'kind' || P[k] === base[k] || P[k] === undefined) continue;
    q.set(short, BOOL.includes(k) ? (P[k] ? '1' : '0') : String(P[k]));
  }
  history.replaceState(null, '', '#' + q.toString());
}

// ---------- controls ----------

const TEXTS = [['q-seed', 'seed'], ['q-ops', 'ops'], ['q-shapes', 'shapes'], ['q-seeds', 'seeds'], ['q-shape', 'shape'], ['q-after', 'after'], ['q-look', 'look'], ['q-title', 'title'], ['q-subtitle', 'subtitle'], ['q-footer', 'footer']];
const RANGES = [['q-depth', 'depth', v => v], ['q-count', 'count', v => v], ['q-frames', 'frames', v => v], ['q-cell', 'cell', v => v + ' px'],
  ['q-kframes', 'frames', v => v], ['q-ktint', 'tint', v => v.toFixed(2)], ['q-khue', 'hue', v => v + '°'], ['q-krange', 'range', v => v + '°'], ['q-kp', 'p', v => v], ['q-kq', 'q', v => v], ['q-cycles', 'cycles', v => v], ['q-spin', 'spin', v => v], ['q-opacity', 'opacity', v => v.toFixed(2)], ['q-scale', 'scale', v => v.toFixed(2)]];
const SEGS = [['q-kcurve', 'curve'], ['q-kblend', 'blend'], ['q-layout', 'layout'], ['q-theme', 'theme'], ['q-paper', 'paper']];
const CHECKS = [['q-duallinks', 'dualLinks'], ['q-landscape', 'landscape'], ['q-rt', 'rt']];

function show() {
  $('q-kind').value = P.kind;
  for (const el of document.querySelectorAll('[data-kind]')) el.classList.toggle('hidden', !el.dataset.kind.split(' ').includes(P.kind));
  for (const [id, k] of TEXTS) if (document.activeElement !== $(id)) $(id).value = P[k] ?? '';
  // (a kind's own sliders are hidden for the others, which have no value for them)
  for (const [id, k, fmt] of RANGES) { $(id).value = P[k] ?? $(id).min; $('w' + id.slice(1)).textContent = P[k] === undefined ? '' : fmt(P[k]); }
  for (const [id, k] of SEGS) for (const b of $(id).children) b.setAttribute('aria-checked', b.dataset.v === P[k]);
  for (const [id, k] of CHECKS) $(id).checked = !!P[k];
}

function bind() {
  const changed = () => { write(); show(); };
  $('q-kind').addEventListener('change', () => {
    // a new kind starts from its own settings; the page and the look stay
    const keep = { paper: P.paper, landscape: P.landscape, theme: P.theme, cell: P.cell, rt: P.rt, look: P.look };
    P = { ...COMMON, ...KINDS[$('q-kind').value], kind: $('q-kind').value, ...keep };
    changed();
  });
  for (const [id, k] of TEXTS) $(id).addEventListener('input', () => { P[k] = $(id).value; write(); });
  for (const [id, k] of RANGES) $(id).addEventListener('input', () => { P[k] = +$(id).value; changed(); });
  for (const [id, k] of SEGS) $(id).addEventListener('click', e => { const v = e.target.closest('button')?.dataset.v; if (v) { P[k] = v; changed(); } });
  for (const [id, k] of CHECKS) $(id).addEventListener('change', () => { P[k] = $(id).checked; changed(); });
  $('q-build').addEventListener('click', () => make().catch(err => { note('Failed: ' + err.message); console.error(err); }));
  $('q-svg').addEventListener('click', () => save(new Blob([made.svg], { type: 'image/svg+xml' }), 'svg'));
  $('q-png').addEventListener('click', () => png().catch(err => note('Failed: ' + err.message)));
}

const note = t => { $('q-note').textContent = t; };

// ---------- building ----------

// the parameters for layout.js, from the settings
function params() {
  const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);
  return {
    ...P,
    // the graph's operators are letters; the table's columns words, - for the seed itself
    ops: P.kind === 'table' ? words(P.ops).map(w => (w === '-' ? '' : w)) : String(P.ops || '').replace(/[\s-]/g, '').split(''),
    shapes: words(P.shapes), seeds: words(P.seeds),
  };
}

let worker = null, names = null;
function ask(msg, onCell) {
  worker ||= new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    worker.onmessage = e => {
      const m = e.data;
      if (m.type === 'names') resolve(m.names);
      else if (m.type === 'done') resolve();
      else onCell?.(m);
    };
    worker.onerror = e => reject(new Error(e.message || 'worker failed'));
    worker.postMessage(msg);
  });
}

// The look: the pasted link's, on no ground, without grain (the poster's paper is the ground).
function look() {
  const h = String(P.look || '').trim();
  const s = (h.includes('#') ? readHash(h.slice(h.indexOf('#'))) : null) || sanitize({});
  return { ...s, ground: 'none', grain: 0, spin: false };
}

let viewer = null;
async function draw(cell, s) {
  viewer ||= new Viewer($('q-canvas'));
  if (P.rt) await viewer.setTrace(true);
  viewer.setMesh({ ...cell.mesh, pos: cell.pos });
  viewer.setSymmetry(cell.symmetry);
  // the link's view if this shape has it, else the shape's first symmetric view
  const views = cell.symmetry.views || [];
  const orient = s.orient === 'free' || views.some(w => w.key === s.orient) ? s.orient : (views[0]?.key || 'free');
  const background = P.theme;
  viewer.set(viewerOptions({ ...s, orient }, { palette: [[0.8, 0.8, 0.8]], background }));
  viewer.set({ palette: paletteOf(s, viewer.classes()).map(linearOf) });
  viewer.orient();
  const blob = await viewer.snapshot(P.cell, null, { samples: 128 });
  return new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); });
}

let made = null;
async function make() {
  $('q-build').disabled = $('q-svg').disabled = $('q-png').disabled = true;
  try {
    const p = params(), s = look(), t0 = performance.now();
    if (!names) { note('Naming the known shapes…'); names = new Map(await ask({ names: NAMES })); }
    const cells = plan(p), built = { cells: new Map(), names };
    note(`Building ${cells.length} shapes…`);
    const errors = [];
    await ask({ cells }, m => {
      if (m.type === 'cell') { built.cells.set(m.key, m); note(`Building: ${built.cells.size} of ${cells.length}`); } else if (m.type === 'error') errors.push(`${m.key}: ${m.message}`);
    });
    const pg = page(p), poster = arrange(p, built, pg);
    // a picture per shape on the poster (merged shapes once)
    const images = new Map();
    if (p.kind === 'knot') {
      // one echo of all the frames, at the picture's size on paper (at most 4096 pixels)
      viewer ||= new Viewer($('q-canvas'));
      const frames = cells.map(c => built.cells.get(c.key)).filter(Boolean);
      const first = frames[0];
      viewer.setMesh({ ...first.mesh, pos: first.pos });
      viewer.set(viewerOptions({ ...s, orient: 'free' }, { palette: [[0.8, 0.8, 0.8]], background: P.theme }));
      const palette = v => paletteOf(s, v.classes()).map(linearOf);
      const size = Math.min(4096, Math.round(poster.nodes[0].size));
      const blob = await knotEcho(viewer, frames, p, { size, background: STAGES[P.theme] || STAGES.paper, palette, onProgress: k => note(`Echo: frame ${k} of ${frames.length}`) });
      images.set('knot', await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); }));
    }
    let i = 0;
    for (const n of poster.nodes) {
      if (images.has(n.key)) continue;
      note(`Drawing ${++i} of ${poster.nodes.length}${P.rt ? ' (path-traced)' : ''}…`);
      images.set(n.key, await draw(built.cells.get(n.key), s));
    }
    const dark = P.theme === 'dark';
    const theme = { bg: STAGES[P.theme] || STAGES.paper, ink: dark ? '#ecebe6' : '#1c1c20', soft: dark ? '#9a9890' : '#77736a' };
    made = { svg: svg(p, pg, poster, images, theme), pg };
    $('q-sheet').innerHTML = made.svg;
    // the preview fits the window; the file keeps its size in millimetres
    const el = $('q-sheet').firstElementChild;
    el.removeAttribute('width'); el.removeAttribute('height');
    el.style.aspectRatio = `${pg.W} / ${pg.H}`;
    note(`${poster.nodes.length} shapes on ${p.paper}${p.landscape ? ' landscape' : ''}, ${((performance.now() - t0) / 1000).toFixed(1)} s.` + (errors.length ? ' Not built: ' + errors.join('; ') : ''));
    $('q-svg').disabled = $('q-png').disabled = false;
  } finally { $('q-build').disabled = false; }
}

function save(blob, ext) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `polyhedra-${P.kind}-${P.paper}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// The SVG drawn into a canvas at 300 dpi. An SVG drawn as an image loads no fonts, so the text
// takes the fonts installed on this computer; the SVG names them in order of preference.
async function canvas() {
  const { W, H } = made.pg;
  const img = new Image(), url = URL.createObjectURL(new Blob([made.svg], { type: 'image/svg+xml' }));
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('the SVG did not load as an image')); img.src = url; });
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  c.getContext('2d').drawImage(img, 0, 0, W, H);
  URL.revokeObjectURL(url);
  return c;
}
async function png() { save(await new Promise(async res => (await canvas()).toBlob(res, 'image/png')), 'png'); }

bind();
show();
window.addEventListener('hashchange', () => { P = read(); show(); });
// for tests/poster.mjs
window.poster = { make, viewer: () => viewer, svg: () => made?.svg, png: async () => (await canvas()).toDataURL('image/png') };
