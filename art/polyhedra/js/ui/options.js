// The state (ui/state.js) as the viewer's options, shared by the page (ui/look.js) and the poster
// page (js/poster/). palette: linear colours; stage: the background colour; dark: whether it is.

import { paletteHex } from '../render/palettes.js';
import { MAX_SWATCHES } from './state.js';

// the colours as hex, as many as the colouring has classes (for the generated palette); one
// colour, and the soft and tube forms, take the tone
export function paletteOf(s, classes) {
  if (s.body !== 'faces' || s.colouring === 'single') return [s.tone];
  return paletteHex(s, Math.min(MAX_SWATCHES, classes));
}

export const STAGES = { dark: '#0f0f10', paper: '#f3efe6', light: '#ffffff' };

export function viewerOptions(s, { palette, background }) {
  return {
    body: s.body, gap: s.gap, thick: s.thick, tubeWidth: s.tubeWidth, tubeSmooth: s.tubeSmooth, inset: s.core,
    material: s.material, rough: s.rough, sss: s.sss, ior: s.ior, glow: s.glow, spec: s.spec,
    iri: { bands: s.iriBands, angle: s.iriAngle, holo: s.iriHolo, cycles: s.iriCycles }, filmBand: s.filmBand, hue: s.hue, chroma: s.chroma,
    colouring: s.body !== 'faces' ? 'single' : s.colouring, palette,
    edge: s.edge, lines: s.lines, depthWidth: s.depthWidth, hidden: s.hidden, ink: s.ink,
    grain: s.grain, stage: STAGES[background] || STAGES.light, dark: background === 'dark',
    ground: s.ground, lift: s.lift, light: s.light, inner: s.inner, fog: s.fog,
    orient: s.orient, elev: s.elev, azim: s.azim, fov: s.fov, blur: s.blur, focus: s.focus, spin: s.spin,
  };
}
