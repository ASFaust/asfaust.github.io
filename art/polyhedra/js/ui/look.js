// The Appearance and Scene panels (docs/ui.md): every control bound to one key of the state,
// which controls show (only from the choices made, never from a preset), and the state turned into
// the viewer's options.

import { st, viewer, writeHash, consistent, MAX_SWATCHES, MAX_BLUR } from './state.js';
import { PRESETS, preset } from './presets.js';
import { paletteHex, linearOf } from '../render/palettes.js';
import { FORM_MATERIALS } from '../render/surface.js';

const $ = id => document.getElementById(id);
const fixed = d => v => v.toFixed(d);
const offOr = d => v => (v ? v.toFixed(d) : 'off');

// Which groups and controls show (data-show in index.html): each only where it changes the picture.
const form = s => s.body === 'soft' || s.body === 'tubes';
const seeThrough = s => s.body === 'lines' || s.material === 'glass';
const SHOW = {
  detach: s => s.body === 'faces',
  thick: s => s.body === 'faces' && s.gap > 0,
  tubes: s => s.body === 'tubes',
  material: s => s.body !== 'lines',
  // the material's own controls (none for the edges alone, which have no material)
  rough: s => SHOW.material(s) && ['glossy', 'metal', 'iridescent'].includes(s.material),
  sss: s => SHOW.material(s) && (s.material === 'matte' || s.material === 'glossy'),
  ior: s => SHOW.material(s) && s.material === 'glass',
  glow: s => SHOW.material(s) && s.material === 'glow',
  iri: s => SHOW.material(s) && s.material === 'iridescent',
  colour: s => s.body !== 'lines',
  // the soft and tube forms take one colour; the iridescent film brings its own
  colouring: s => s.body === 'faces' && s.material !== 'iridescent',
  tone: s => s.material !== 'iridescent' && (form(s) || s.colouring === 'single'),
  palette: s => s.body === 'faces' && s.material !== 'iridescent' && s.colouring !== 'single',
  hue: s => s.material === 'iridescent' || (SHOW.palette(s) && s.palette === 'generated'),
  // the soft and tube forms draw no lines
  edges: s => !form(s),
  edgekind: s => !form(s) && s.edge > 0,
  hidden: s => !form(s) && s.edge > 0 && s.lines === 'drawn' && seeThrough(s),
  depthwidth: s => !form(s) && s.edge > 0 && s.lines !== 'painted',
  lift: s => s.ground !== 'none',
  focus: s => s.blur > 0,
};

// Tiles are often very thin, so the thickness slider is logarithmic: from THIN to 1 edge length,
// each step the same factor thicker; its far left is flat. Detach goes as the square, so small
// gaps get most of the travel.
const THIN = 0.002, MAX_GAP = 0.6;
const toThick = p => (p <= 0 ? 0 : +(THIN * (1 / THIN) ** p).toPrecision(3));
const fromThick = v => (v <= 0 ? 0 : Math.max(0.001, Math.log(v / THIN) / Math.log(1 / THIN)));

// The sliders: [id, key, shown value, slider → value, value → slider]. The depth of field's
// slider is the square root of the opening, so that small openings get most of its travel.
const SLIDERS = [
  ['p-gap', 'gap', offOr(3), v => +(MAX_GAP * v * v).toFixed(4), v => Math.sqrt(v / MAX_GAP)],
  ['p-thick', 'thick', v => (v ? (v < 0.1 ? v.toPrecision(2) : v.toFixed(2)) : 'flat'), toThick, fromThick],
  ['p-tubewidth', 'tubeWidth', fixed(2)], ['p-tubesmooth', 'tubeSmooth', fixed(0)], ['p-core', 'core', offOr(2)],
  ['p-rough', 'rough', fixed(2)], ['p-sss', 'sss', offOr(2)], ['p-ior', 'ior', fixed(2)], ['p-glow', 'glow', fixed(2)],
  ['p-ibands', 'iriBands', fixed(2)], ['p-spec', 'spec', offOr(2)], ['p-filmband', 'filmBand', fixed(1)],
  ['p-iangle', 'iriAngle', fixed(2)], ['p-iholo', 'iriHolo', fixed(2)], ['p-icycles', 'iriCycles', fixed(2)],
  ['p-hue', 'hue', v => v + '°'], ['p-chroma', 'chroma', fixed(2)],
  ['p-edge', 'edge', offOr(2)], ['p-hidden', 'hidden', offOr(2)], ['p-depthwidth', 'depthWidth', offOr(2)],
  ['p-grain', 'grain', offOr(2)], ['p-lift', 'lift', v => (v ? v.toFixed(2) : 'on it')], ['p-inner', 'inner', offOr(2)], ['p-fog', 'fog', offOr(2)],
  ['p-elev', 'elev', v => v + '°'], ['p-fov', 'fov', v => v + '°'],
  ['p-blur', 'blur', offOr(3), v => +(MAX_BLUR * v * v).toFixed(4), v => Math.sqrt(v / MAX_BLUR)],
  ['p-focus', 'focus', v => (v === 0 ? 'nearest' : v === 1 ? 'farthest' : v.toFixed(2))],
];
const SELECTS = [['p-colouring', 'colouring'], ['p-palette', 'palette'], ['p-lines', 'lines'], ['p-ink', 'ink'],
  ['p-ground', 'ground'], ['p-light', 'light'], ['p-orient', 'orient']];
const SEGMENTS = [['p-body', 'body'], ['p-material', 'material']];

// The scene's background: chosen, or else the theme's. It does not change with the theme once
// chosen.
export function background() { return st.bg || (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'); }
export function stageBackground() { return { dark: '#0f0f10', paper: '#f3efe6' }[background()] || '#ffffff'; }

// the palette as hex strings, as many as the colouring needs (for the generated one)
const paletteNow = () => paletteHex(st, Math.min(MAX_SWATCHES, viewer.classes()));
// One colour (and the soft and tube forms) is the tone; otherwise the palette. The same array while
// nothing changes, so that the viewer only recolours when it must.
let palKey = '', palLinear = null;
function currentPalette() {
  const s = st, one = s.body !== 'faces' || s.colouring === 'single';
  const hex = one ? [s.tone] : paletteNow(), key = hex.join();
  if (key !== palKey) { palKey = key; palLinear = hex.map(linearOf); }
  return palLinear;
}

// the state as the viewer's options
function viewerOptions() {
  const s = st;
  return {
    body: s.body, gap: s.gap, thick: s.thick, tubeWidth: s.tubeWidth, tubeSmooth: s.tubeSmooth, inset: s.core,
    material: s.material, rough: s.rough, sss: s.sss, ior: s.ior, glow: s.glow, spec: s.spec,
    iri: { bands: s.iriBands, angle: s.iriAngle, holo: s.iriHolo, cycles: s.iriCycles }, filmBand: s.filmBand, hue: s.hue, chroma: s.chroma,
    colouring: s.body !== 'faces' ? 'single' : s.colouring, palette: currentPalette(),
    edge: s.edge, lines: s.lines, depthWidth: s.depthWidth, hidden: s.hidden, ink: s.ink,
    grain: s.grain, stage: stageBackground(), dark: background() === 'dark',
    ground: s.ground, lift: s.lift, light: s.light, inner: s.inner, fog: s.fog,
    orient: s.orient, elev: s.elev, azim: s.azim, fov: s.fov, blur: s.blur, focus: s.focus, spin: s.spin,
  };
}

// Shows the state in the controls and sends it to the viewer.
export function showLook() {
  const s = st;
  for (const el of document.querySelectorAll('[data-show]')) el.classList.toggle('hidden', !SHOW[el.dataset.show](s));
  for (const [id, key, fmt, , from] of SLIDERS) {
    $(id).value = from ? from(s[key]) : s[key];
    $('v' + id.slice(1)).textContent = fmt(s[key]);
  }
  for (const [id, key] of SELECTS) if ([...$(id).options].some(o => o.value === s[key])) $(id).value = s[key];
  for (const [id, key] of SEGMENTS) for (const b of $(id).children) b.setAttribute('aria-checked', b.dataset.v === s[key]);
  // the forms take neither glass nor the film
  for (const b of $('p-material').children) b.disabled = form(s) && !FORM_MATERIALS.includes(b.dataset.v);
  $('material-note').textContent = form(s) ? 'Glass and iridescent are for the faces.' : '';
  $('p-bg').value = background();
  $('p-spin').checked = s.spin;
  // only when it differs, so that an open picker keeps its state
  if ($('p-tone').value !== s.tone) $('p-tone').value = s.tone;
  // the hue means nothing without chroma
  $('p-hue').disabled = s.chroma === 0;
  $('stage').style.background = stageBackground();
  viewer.set(viewerOptions());
  // a generated palette has as many colours as the colouring has classes, which the viewer
  // knows only once it has the colouring
  const pal = palLinear;
  if (currentPalette() !== pal) viewer.set({ palette: palLinear });
  showSwatches();
}

// One colour picker per palette entry. Editing one turns the palette into a custom one. The pickers
// are only rebuilt when their number or colours change, so an open picker stays open while used.
let swatchKey = '';
function showSwatches() {
  const s = st, hex = paletteNow(), key = s.palette + ':' + hex.join();
  $('swatch-add').classList.toggle('hidden', s.palette !== 'custom' || hex.length >= MAX_SWATCHES);
  $('swatch-remove').classList.toggle('hidden', s.palette !== 'custom' || hex.length <= 1);
  if (key === swatchKey) return;
  swatchKey = key;
  const box = $('swatches'), inputs = [...box.querySelectorAll('oklch-picker')];
  hex.forEach((c, i) => {
    let el = inputs[i];
    if (!el) {
      el = document.createElement('oklch-picker');
      el.title = `Colour ${i + 1}`;
      el.addEventListener('input', () => {
        const list = paletteNow().slice();
        list[i] = el.value;
        st.palette = 'custom';
        st.custom = list;
        changed();
      });
      box.append(el);
    }
    if (el.value !== c) el.value = c;
  });
  for (const el of inputs.slice(hex.length)) el.remove();
}

function changed() {
  consistent(st);
  showLook();
  writeHash();
}

// The symmetric views of the shape for the orientation menu: "5-fold, on a pentagon". A view the
// link asked for that this shape does not have falls back to free.
const POLYGONS = { 3: 'triangle', 4: 'square', 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon', 9: 'nonagon', 10: 'decagon', 12: 'dodecagon' };
export function showViews(views = []) {
  const sel = $('p-orient');
  const name = w => w.kind === 'f' ? `a ${POLYGONS[w.sides] || w.sides + '-gon'}` : w.kind === 'v' ? 'a vertex' : 'an edge';
  const labels = views.map(w => `${w.order > 1 ? w.order + '-fold, on ' : 'On '}${name(w)}`);
  sel.replaceChildren(new Option('Free', 'free'), ...views.map((w, i) => {
    // the same label twice (two orbits of pentagons on 5-fold axes) gets a number
    const same = labels.filter(l => l === labels[i]).length > 1 ? ` (${labels.slice(0, i + 1).filter(l => l === labels[i]).length})` : '';
    return new Option(labels[i] + same, w.key);
  }));
  if (st.orient !== 'free' && !views.some(w => w.key === st.orient)) { st.orient = 'free'; writeHash(); }
  showLook();
}

export function bindLook() {
  for (const [id, key, , to] of SLIDERS) $(id).addEventListener('input', () => { st[key] = to ? to(+$(id).value) : +$(id).value; changed(); });
  for (const [id, key] of SELECTS) $(id).addEventListener('input', () => {
    // a fresh custom palette starts from what is shown
    if (key === 'palette' && $(id).value === 'custom' && !st.custom.length) st.custom = paletteNow().slice();
    st[key] = $(id).value;
    changed();
  });
  for (const [id, key] of SEGMENTS) $(id).addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    st[key] = b.dataset.v;
    changed();
  });
  $('p-bg').addEventListener('input', () => { st.bg = $('p-bg').value; changed(); });
  $('p-spin').addEventListener('input', () => { st.spin = $('p-spin').checked; changed(); });
  $('p-tone').addEventListener('input', () => { st.tone = $('p-tone').value; changed(); });
  $('swatch-add').addEventListener('click', () => { st.custom = [...paletteNow(), paletteNow().at(-1)]; changed(); });
  $('swatch-remove').addEventListener('click', () => { st.custom = paletteNow().slice(0, -1); changed(); });
  // a preset is an action: it sets its keys, then the menu is ready for the next
  const menu = $('p-preset');
  for (const [key, label] of PRESETS) menu.append(new Option(label, key));
  menu.addEventListener('input', () => {
    const p = preset(menu.value);
    menu.value = '';
    if (!p) return;
    Object.assign(st, p);
    changed();
  });
  // the theme toggle lives in the page; the scene follows it until a background is chosen
  new MutationObserver(showLook).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
