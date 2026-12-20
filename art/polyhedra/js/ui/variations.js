// Iridescent variations (backlog C1): a sheet of the current view with the film's settings varied
// at random, for finding a look without working the nine sliders one by one. The first picture is
// the current setting; clicking one adopts it, and the next sheet varies round it, half as widely
// each time (Wider starts broad again). Each setting is a point in a unit cube, one axis per
// slider (the band width on a log scale, the hue round a circle).

import { st, viewer, writeHash } from './state.js';
import { showLook, stageBackground } from './look.js';

const $ = id => document.getElementById(id);
const CELLS = 16, THUMB = 256, BROAD = 0.5, NARROWEST = 0.04;

// [state key, lowest, highest, kind]: kind log is spaced by factors, wrap goes round
// (chroma and cycles start above 0: no chroma is white, no cycles one flat colour)
const AXES = [
  ['iriBands', 0, 2], ['iriAngle', 0, 2], ['iriHolo', 0, 2], ['iriCycles', 0.15, 4],
  ['filmBand', 0.5, 10, 'log'], ['hue', 0, 360, 'wrap'], ['chroma', 0.05, 0.25], ['spec', 0, 1], ['rough', 0, 1],
];
const toUnit = ([, lo, hi, kind], v) => Math.min(1, Math.max(0, kind === 'log' ? Math.log(v / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo)));
function fromUnit([key, lo, hi, kind], u) {
  if (kind === 'wrap') return Math.round((((u % 1) + 1) % 1) * hi) % 360;
  // reflected at the ends, so values do not pile up on them
  u = Math.abs(u) % 2;
  if (u > 1) u = 2 - u;
  const v = kind === 'log' ? lo * (hi / lo) ** u : lo + u * (hi - lo);
  return key === 'hue' ? Math.round(v) : +v.toFixed(3);
}
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

const current = () => Object.fromEntries(AXES.map(([k]) => [k, st[k]]));
function around(centre, spread) {
  return Object.fromEntries(AXES.map(a => [a[0], fromUnit(a, toUnit(a, centre[a[0]]) + spread * gauss())]));
}
// a setting as the viewer's options
const options = s => ({
  iri: { bands: s.iriBands, angle: s.iriAngle, holo: s.iriHolo, cycles: s.iriCycles },
  filmBand: s.filmBand, hue: s.hue, chroma: s.chroma, spec: s.spec, rough: s.rough,
});

let spread = BROAD, run = 0;

async function sheet() {
  const mine = ++run, grid = $('varGrid'), centre = current();
  const settings = [centre, ...Array.from({ length: CELLS - 1 }, () => around(centre, spread))];
  grid.replaceChildren(...settings.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = i ? 'Take this one' : 'The current setting';
    if (!i) b.classList.add('current');
    b.addEventListener('click', () => {
      Object.assign(st, s);
      writeHash();
      showLook();
      spread = Math.max(NARROWEST, spread / 2);
      sheet();
    });
    return b;
  }));
  $('varSpread').textContent = `spread ${Math.round(spread * 100)} %`;
  // one picture per frame; the path tracer stays out of it (it would take minutes)
  const tracing = viewer.tracing;
  viewer.tracing = false;
  try {
    for (let i = 0; i < settings.length; i++) {
      if (mine !== run || !$('varDialog').open) return;
      viewer.set(options(settings[i]));
      const blob = await viewer.snapshot(THUMB, stageBackground());
      if (mine !== run) return;
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      img.onload = () => URL.revokeObjectURL(img.src);
      grid.children[i].append(img);
      await new Promise(r => requestAnimationFrame(r));
    }
  } finally {
    viewer.tracing = tracing;
    viewer.set(options(current()));
  }
}

export function bindVariations() {
  const dialog = $('varDialog');
  $('varBtn').addEventListener('click', () => { spread = BROAD; dialog.showModal(); sheet(); });
  $('varAgain').addEventListener('click', sheet);
  $('varWider').addEventListener('click', () => { spread = Math.min(1, spread * 2); sheet(); });
  $('varClose').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { run++; });
}
