// The page's state: the shape (its notation and chain of steps) and how it is drawn, all of it in
// the URL so a link replays it (docs/ui.md lists the keys). Shared by every panel: st is the one
// state object (panels change its fields; load() replaces it), viewer the viewer.

import { NUM, ONE, stepsText, parseSteps } from '../realize/chain.js';
import { BODIES, COLOURINGS, INKS, LINES } from '../render/viewer.js';
import { GROUNDS, LIGHT_NAMES } from '../render/stage.js';
import { BLENDS, MASKS } from '../render/echo.js';
import { MATERIALS } from '../render/surface.js';
import { PALETTES, isHex } from '../render/palettes.js';

export let st = null, viewer = null;
export function setState(s) { st = s; }
export function setViewer(v) { viewer = v; }

export const MAX_SWATCHES = 16;
// the widest lens opening (depth of field), in units of the shape's radius
export const MAX_BLUR = 0.5;
// the longest chain of optimizers kept in the URL
export const MAX_STEPS = 24;
export const DEFAULTS = {
  text: 'tkD', steps: [{ opt: 'canonical' }],
  // Appearance: body, material, colour, edges
  body: 'faces', gap: 0, thick: 0.3, tubeWidth: 0.15, tubeSmooth: 2, core: 0,
  material: 'matte', rough: 0.35, sss: 0, ior: 1.5, glow: 0.6, spec: 0,
  iriBands: 1, iriAngle: 1, iriHolo: 0, iriCycles: 1, filmBand: 2.5,
  colouring: 'origin', palette: 'generated', custom: [], tone: '#eeeeea', hue: 230, chroma: 0.12,
  edge: 0.5, lines: 'drawn', depthWidth: 0, hidden: 0.25, ink: 'auto',
  // Scene: background, ground, light, camera
  bg: '', grain: 0, ground: 'none', lift: 0, light: 'soft', inner: 0, fog: 0,
  orient: 'free', elev: 0, azim: 0, fov: 30, blur: 0, focus: 0.5, spin: false,
  // Echo (posters C2, C3): source, frames, spacing, blend, opacity, gain, colour over time (on,
  // start hue, range in degrees, strength), mask, last on top, turn angle
  echoSource: 'run', echoFrames: 40, echoSpacing: 'change', echoBlend: 'over', echoOpacity: 0.15, echoGain: 1,
  echoTint: false, echoHue: 20, echoRange: 300, echoStrength: 0.8, echoMask: 'none', echoLast: true, echoAngle: 30, echoFrom: 1, echoCurve: 1, echoDuo: '', echoReverse: false, echoShrink: 1,
  echoDist: 2, echoDir: 0, echoScale: 0.2,
};

// the short keys of the URL
export const KEYS = {
  text: 'n', steps: 'm',
  body: 'b', gap: 'gap', thick: 'thk', tubeWidth: 'tw', tubeSmooth: 'tr', core: 'core',
  material: 'mat', rough: 'ro', sss: 'ss', ior: 'ior', glow: 'gl', spec: 'sp',
  iriBands: 'ib', iriAngle: 'ia', iriHolo: 'iho', iriCycles: 'icy', filmBand: 'fb',
  colouring: 'c', palette: 'pal', custom: 'pc', tone: 'tn', hue: 'h', chroma: 'ch',
  edge: 'e', lines: 'ln', depthWidth: 'ed', hidden: 'hid', ink: 'ink',
  bg: 'bg', grain: 'gn', ground: 'gr', lift: 'lift', light: 'li', inner: 'in', fog: 'fog',
  orient: 'or', elev: 'el', azim: 'az', fov: 'fov', blur: 'dof', focus: 'fo', spin: 'spin',
  echoSource: 'xs', echoFrames: 'xn', echoSpacing: 'xsp', echoBlend: 'xb', echoOpacity: 'xo', echoGain: 'xg',
  echoTint: 'xt', echoHue: 'xh', echoRange: 'xr', echoStrength: 'xa', echoMask: 'xm', echoLast: 'xl', echoAngle: 'xang', echoFrom: 'xw', echoCurve: 'xwc', echoDuo: 'xduo', echoReverse: 'xrv', echoShrink: 'xshr',
  echoDist: 'xd', echoDir: 'xdir', echoScale: 'xsc',
};

// What only some bodies can be: the soft and tube forms take one colour, and neither glass nor the
// iridescent film (built for faces only). Applied after every change, so the state never holds a
// combination the panels do not offer.
export function consistent(s) {
  if (s.body === 'soft' || s.body === 'tubes') {
    if (s.material === 'glass' || s.material === 'iridescent') s.material = 'glossy';
  }
  return s;
}

export function sanitize(s) {
  const hex = (v, d) => (isHex(v) ? v.toLowerCase() : d);
  return consistent({
    text: typeof s.text === 'string' && s.text.trim() ? s.text.replace(/\s+/g, '').slice(0, 60) : DEFAULTS.text,
    steps: (Array.isArray(s.steps) ? s.steps.slice(0, MAX_STEPS) : DEFAULTS.steps).map(t => ({ ...t })),
    body: ONE(s.body, BODIES, DEFAULTS.body),
    gap: NUM(s.gap, 0, 0.6, DEFAULTS.gap),
    thick: NUM(s.thick, 0, 1, DEFAULTS.thick),
    tubeWidth: NUM(s.tubeWidth, 0.01, 0.4, DEFAULTS.tubeWidth),
    tubeSmooth: Math.round(NUM(s.tubeSmooth, 0, 2, DEFAULTS.tubeSmooth)),
    core: NUM(s.core, 0, 0.95, DEFAULTS.core),
    material: ONE(s.material, MATERIALS, DEFAULTS.material),
    rough: NUM(s.rough, 0, 1, DEFAULTS.rough),
    sss: NUM(s.sss, 0, 1, DEFAULTS.sss),
    ior: NUM(s.ior, 1, 2.5, DEFAULTS.ior),
    glow: NUM(s.glow, 0, 1, DEFAULTS.glow),
    spec: NUM(s.spec, 0, 1, DEFAULTS.spec),
    iriBands: NUM(s.iriBands, 0, 2, DEFAULTS.iriBands),
    iriAngle: NUM(s.iriAngle, 0, 2, DEFAULTS.iriAngle),
    iriHolo: NUM(s.iriHolo, 0, 2, DEFAULTS.iriHolo),
    iriCycles: NUM(s.iriCycles, 0, 4, DEFAULTS.iriCycles),
    filmBand: NUM(s.filmBand, 0.5, 10, DEFAULTS.filmBand),
    colouring: ONE(s.colouring, COLOURINGS, DEFAULTS.colouring),
    palette: ONE(s.palette, Object.keys(PALETTES), DEFAULTS.palette),
    custom: Array.isArray(s.custom) ? s.custom.filter(isHex).slice(0, MAX_SWATCHES) : [],
    tone: hex(s.tone, DEFAULTS.tone),
    hue: Math.round(NUM(s.hue, 0, 359, DEFAULTS.hue)),
    chroma: NUM(s.chroma, 0, 0.25, DEFAULTS.chroma),
    edge: NUM(s.edge, 0, 1, DEFAULTS.edge),
    lines: ONE(s.lines, LINES, DEFAULTS.lines),
    depthWidth: NUM(s.depthWidth, 0, 1, DEFAULTS.depthWidth),
    hidden: NUM(s.hidden, 0, 1, DEFAULTS.hidden),
    ink: ONE(s.ink, INKS, DEFAULTS.ink),
    // '' follows the page's theme until a background is chosen
    bg: ONE(s.bg, ['light', 'dark', 'paper'], ''),
    grain: NUM(s.grain, 0, 1, DEFAULTS.grain),
    ground: ONE(s.ground, GROUNDS, DEFAULTS.ground),
    lift: NUM(s.lift, 0, 1, DEFAULTS.lift),
    light: ONE(s.light, LIGHT_NAMES, DEFAULTS.light),
    inner: NUM(s.inner, 0, 1, DEFAULTS.inner),
    fog: NUM(s.fog, 0, 1, DEFAULTS.fog),
    orient: typeof s.orient === 'string' && /^(free|[fve]\d{1,5})$/.test(s.orient) ? s.orient : DEFAULTS.orient,
    elev: Math.round(NUM(s.elev, -89, 89, DEFAULTS.elev)),
    azim: Math.round(NUM(s.azim, -180, 180, DEFAULTS.azim)),
    fov: Math.round(NUM(s.fov, 2, 70, DEFAULTS.fov)),
    blur: NUM(s.blur, 0, MAX_BLUR, DEFAULTS.blur),
    focus: NUM(s.focus, 0, 1, DEFAULTS.focus),
    spin: typeof s.spin === 'boolean' ? s.spin : DEFAULTS.spin,
    echoSource: ONE(s.echoSource, ['run', 'turn', 'move', 'scale'], DEFAULTS.echoSource),
    echoFrames: Math.round(NUM(s.echoFrames, 2, 2000, DEFAULTS.echoFrames)),
    echoSpacing: ONE(s.echoSpacing, ['time', 'change'], DEFAULTS.echoSpacing),
    echoBlend: ONE(s.echoBlend, BLENDS, DEFAULTS.echoBlend),
    echoOpacity: NUM(s.echoOpacity, 0.01, 1, DEFAULTS.echoOpacity),
    echoGain: NUM(s.echoGain, 0.05, 20, DEFAULTS.echoGain),
    echoTint: typeof s.echoTint === 'boolean' ? s.echoTint : DEFAULTS.echoTint,
    echoHue: Math.round(NUM(s.echoHue, 0, 359, DEFAULTS.echoHue)),
    echoRange: Math.round(NUM(s.echoRange, -720, 720, DEFAULTS.echoRange)),
    echoStrength: NUM(s.echoStrength, 0, 1, DEFAULTS.echoStrength),
    echoMask: ONE(s.echoMask, MASKS, DEFAULTS.echoMask),
    echoLast: typeof s.echoLast === 'boolean' ? s.echoLast : DEFAULTS.echoLast,
    echoFrom: NUM(s.echoFrom, 0.01, 1, DEFAULTS.echoFrom),
    echoCurve: NUM(s.echoCurve, 0.25, 4, DEFAULTS.echoCurve),
    // two colours, 'rrggbb-rrggbb': the frames go from the one to the other (empty: the hue ramp)
    echoDuo: typeof s.echoDuo === 'string' && /^[0-9a-f]{6}-[0-9a-f]{6}$/i.test(s.echoDuo) ? s.echoDuo.toLowerCase() : DEFAULTS.echoDuo,
    echoReverse: typeof s.echoReverse === 'boolean' ? s.echoReverse : DEFAULTS.echoReverse,
    echoShrink: NUM(s.echoShrink, 0.2, 1, DEFAULTS.echoShrink),
    echoAngle: Math.round(NUM(s.echoAngle, 1, 720, DEFAULTS.echoAngle)),
    echoDist: NUM(s.echoDist, 0.05, 8, DEFAULTS.echoDist),
    echoDir: Math.round(NUM(s.echoDir, 0, 359, DEFAULTS.echoDir)),
    echoScale: NUM(s.echoScale, 0.02, 5, DEFAULTS.echoScale),
  });
}

// The state as the part of the URL after '#': only what differs from the defaults.
export function hashText(s) {
  const parts = ['n=' + encodeURIComponent(s.text)];
  for (const [k, short] of Object.entries(KEYS)) {
    if (k === 'text' || s[k] === DEFAULTS[k]) continue;
    if (k === 'steps') { const m = stepsText(s.steps); if (m !== 'canonical') parts.push('m=' + m); continue; }
    if (k === 'custom') { if (s.palette === 'custom') parts.push('pc=' + s.custom.map(c => c.slice(1)).join(',')); continue; }
    if (k === 'tone') { parts.push('tn=' + s.tone.slice(1)); continue; }
    parts.push(short + '=' + (typeof s[k] === 'boolean' ? +s[k] : s[k]));
  }
  return parts.join('&');
}

export function writeHash() { history.replaceState(null, '', '#' + hashText(st)); }

// The state in a hash (default: the page's), or null without one.
export function readHash(hash = location.hash) {
  const h = hash.replace(/^#/, '');
  if (!h) return null;
  const q = {};
  for (const kv of h.split('&')) {
    const i = kv.indexOf('=');
    if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
  }
  const s = {};
  for (const [k, short] of Object.entries(KEYS)) {
    const v = q[short];
    s[k] = typeof DEFAULTS[k] === 'boolean' && v !== undefined ? v === '1' : v;
  }
  s.custom = q.pc ? q.pc.split(',').map(c => '#' + c) : [];
  s.tone = q.tn ? '#' + q.tn : undefined;
  s.steps = q.m === undefined ? undefined : parseSteps(q.m, q.rg);
  return sanitize(s);
}
