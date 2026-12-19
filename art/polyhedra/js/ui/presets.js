// "Start from…" (docs/ui.md): the presets, formerly the looks (R1). Choosing one is an action: it
// sets every key of BASE (all of the look, and the scene keys a look needs) to the preset's
// values, so nothing is left over from the one before, and hides nothing. Not touched: the hue and
// chroma, a custom palette's colours, and the camera (orientation, height, azimuth, perspective,
// depth of field, focus, turning).

const BASE = {
  body: 'faces', gap: 0, thick: 0.3, tubeWidth: 0.15, tubeSmooth: 2, core: 0,
  material: 'matte', rough: 0.35, sss: 0, ior: 1.5, glow: 0.6, spec: 0,
  iriBands: 1, iriAngle: 1, iriHolo: 0, iriCycles: 1, filmBand: 2.5,
  colouring: 'single', tone: '#eeeeea',
  edge: 0, lines: 'drawn', depthWidth: 0, hidden: 0.25, ink: 'auto',
  bg: '', grain: 0, ground: 'none', lift: 0, light: 'soft', inner: 0, fog: 0,
};

// [key, label, the values that differ from BASE]
export const PRESETS = [
  // ink on paper, the lines behind lighter (diagram.png)
  ['paper', 'Paper drawing', { body: 'lines', edge: 0.3, ink: 'dark', bg: 'paper', grain: 0.5 }],
  // Wikipedia: flat colours by kind of face, dark edges
  ['mathy', 'Mathy', { colouring: 'sides', palette: 'generated', edge: 0.4, ink: 'dark' }],
  ['sculpture', 'Sculpture', { sss: 0.5, ground: 'backdrop' }],
  ['tiles', 'Detached tiles', { gap: 0.15, thick: 0.4, sss: 0.5, ground: 'backdrop' }],
  ['glass', 'Glass', { material: 'glass', tone: '#ffffff', edge: 0.2, hidden: 0.3, ground: 'backdrop' }],
  ['iridescent', 'Iridescent', { material: 'iridescent', edge: 0.15 }],
  // dark tiles round a light, in fog: shafts of light between the cracks (owner, 2026-10-24)
  ['godrays', 'Godrays', { gap: 0.1, tone: '#2a2a2e', bg: 'dark', light: 'none', inner: 0.8, fog: 0.5 }],
  // smooth gold tubes along the edges (R13)
  ['tubes', 'Tubes', { body: 'tubes', material: 'metal', rough: 0.25, tone: '#e2a84a', ground: 'backdrop' }],
  // thin glowing tubes on dark round a smooth metal core that reflects them
  ['glow', 'Glowing lines', { body: 'tubes', material: 'glow', glow: 0.6, tone: '#9fd4ff', tubeWidth: 0.025, tubeSmooth: 0, core: 0.75, bg: 'dark', light: 'none' }],
  // the faces smoothed into a soft, waxy body (R14, R15)
  ['soft', 'Soft', { body: 'soft', material: 'glossy', sss: 0.6, tone: '#d6382b', ground: 'backdrop' }],
];

export function preset(key) {
  const p = PRESETS.find(p => p[0] === key);
  return p ? { ...BASE, ...p[2] } : null;
}
