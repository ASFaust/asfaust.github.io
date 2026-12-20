// The page: makes the viewer, wires the panels (js/ui/), and opens the state in the link.
//   ui/state.js     the state and the URL
//   ui/shape.js     Shape panel           ui/realize.js  Realization panel, the worker, Share
//   ui/look.js      Appearance and Scene  ui/presets.js  "Start from…"
//   ui/export.js    Export panel, the toolbar's Save PNG and RT
//   ui/variations.js  the iridescent variations sheet
//   ui/echo.js      Echo panel: long exposures of a run or a turn (render/echo.js)

import { Viewer } from './render/viewer.js';
import { INSTANT } from './realize/pipeline.js';
import { NUM, POINTED } from './realize/chain.js';
import { MAX_N } from './graph/seeds.js';
import { EXAMPLES } from './ui/examples.js';
import { st, setState, setViewer, writeHash, readHash, sanitize } from './ui/state.js';
import { bindLook, showLook } from './ui/look.js';
import { run, optimize, share, showMix, mixFromLast, setMixWeights } from './ui/realize.js';
import { buildPickers, setText, randomText, opsPart, FAMILY } from './ui/shape.js';
import { bindExport } from './ui/export.js';
import { bindVariations } from './ui/variations.js';
import { bindEcho, showEcho } from './ui/echo.js';

const $ = id => document.getElementById(id);

const viewer = new Viewer($('canvas'));
setViewer(viewer);
// dragging round a symmetric view moves the camera; the link keeps where it ended up
viewer.onOrbit = (az, el, end) => {
  st.azim = Math.round(az); st.elev = Math.round(el);
  $('p-elev').value = st.elev; $('v-elev').textContent = st.elev + '°';
  if (end) writeHash();
};

buildPickers();
bindLook();
bindExport();
bindVariations();
bindEcho();

// ---------- shape ----------

$('goBtn').addEventListener('click', () => setText($('p-notation').value));
$('p-notation').addEventListener('keydown', e => { if (e.key === 'Enter') setText($('p-notation').value); });
$('p-seed').addEventListener('change', () => {
  const v = $('p-seed').value;
  const n = FAMILY.includes(v) ? (+$('p-n').value >= 3 ? +$('p-n').value : 5) : '';
  setText(opsPart() + v + n);
});
$('p-n').addEventListener('change', () => {
  const v = $('p-seed').value;
  if (!FAMILY.includes(v)) return;
  const n = Math.round(NUM($('p-n').value, v === 'U' ? 2 : 3, MAX_N, 5));
  setText(opsPart() + v + n);
});
$('p-named').addEventListener('change', () => { if ($('p-named').value) setText($('p-named').value); });
$('randomBtn').addEventListener('click', () => setText(randomText()));
$('resetBtn').addEventListener('click', () => viewer.resetView());

// ---------- realization ----------

for (const b of document.querySelectorAll('.opts button[data-opt]')) b.addEventListener('click', () => optimize(b.dataset.opt));
$('p-regularity').addEventListener('keydown', e => { if (e.key === 'Enter') optimize('regular'); });
$('p-pointedness').addEventListener('keydown', e => { if (e.key === 'Enter') optimize('star'); });
// stepping the number browses the spectral starts; touch screens show no arrows on number fields,
// hence the buttons
$('p-spectral').addEventListener('change', () => optimize('spectral'));
const stepSpectral = d => { $('p-spectral').value = Math.max(1, Math.round(NUM($('p-spectral').value, 1, 9999, 1)) + d); optimize('spectral'); };
$('spectral-prev').addEventListener('click', () => stepSpectral(-1));
$('spectral-next').addEventListener('click', () => stepSpectral(1));
$('shareBtn').addEventListener('click', share);
$('mix-from').addEventListener('click', mixFromLast);
// another matrix has another list, which starts again from its smoothest layout
$('p-matrix').addEventListener('change', () => { $('p-spectral').value = 1; optimize('spectral'); });
$('p-subgroup').addEventListener('change', () => optimize('symmetric'));

// ---------- opening a state ----------

// Opens a state, as on loading a link: the shape, its chain and the look.
function load(state) {
  setState(state);
  // the regularity field starts at the last value used
  $('p-regularity').value = st.steps.filter(t => t.opt === 'regular').at(-1)?.regularity ?? 1;
  $('p-pointedness').value = st.steps.filter(t => t.opt === 'star').at(-1)?.pointedness ?? 0.3;
  $('p-spectral').value = st.steps.find(t => t.opt === 'spectral')?.index ?? 1;
  // the switches and the mix start as the last step left them
  {
    const t = st.steps.filter(t => !INSTANT.includes(t.opt) && t.opt !== 'stellate').at(-1);
    $('p-whiten').checked = !!t?.flags?.includes('w');
    $('p-keep').checked = !t?.flags?.includes('a');
    const mix = st.steps.filter(t => t.opt === 'mix').at(-1);
    if (mix) setMixWeights({ ...mix.weights });
    if (POINTED.some(k => st.steps.at(-1)?.opt === k || mix?.weights[k])) $('p-pointedness').value = (POINTED.includes(st.steps.at(-1)?.opt) ? st.steps.at(-1) : mix).pointedness ?? 0.3;
    showMix();
  }
  $('p-matrix').value = st.steps.find(t => t.opt === 'spectral')?.matrix ?? 'adjacency';
  $('p-subgroup').value = st.steps.find(t => t.opt === 'symmetric')?.group ?? 'all';
  showLook();
  showEcho();
  $('p-notation').value = st.text;
  run();
}
// Echo presets: the settings that worked, put over the link (the shape and its chain are kept)
const PRESETS = {
  ink: 'b=lines&e=0.06&ink=dark&bg=paper&xs=run&xn=1000&xb=ink&xw=0.05&xwc=2&xl=1&xt=1&xh=40&xr=200&xa=0.8&xduo=&xrv=0&xshr=1',
  stickers: 'b=&bg=&c=single&tn=ffffff&e=0.3&ink=dark&xs=run&xn=8&xb=over&xo=1&xl=0&xt=1&xa=1&xduo=0b2a8f-b8380c&xrv=1&xshr=0.7&xw=1',
};
$('echo-presets').addEventListener('click', e => {
  const b = e.target.closest('button[data-preset]');
  if (!b) return;
  const h = new URLSearchParams(location.hash.slice(1));
  for (const [k, v] of new URLSearchParams(PRESETS[b.dataset.preset])) { if (v === '') h.delete(k); else h.set(k, v); }
  history.replaceState(null, '', '#' + h.toString().replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%2F/g, '/'));
  load(readHash());
});
// an example from the menu is opened like its link
$('p-example').addEventListener('change', () => {
  const link = $('p-example').value;
  if (!link) return;
  history.replaceState(null, '', '#' + link);
  load(readHash());
  $('p-example').value = '';
});
{
  const menu = $('p-example');
  menu.append(new Option('—', ''));
  for (const [group, list] of EXAMPLES) {
    const g = document.createElement('optgroup');
    g.label = group;
    for (const [name, link] of list) g.append(new Option(name, link));
    menu.append(g);
  }
}
load(readHash() || sanitize({}));
