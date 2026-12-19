// The paper grain has no stripes or other direction (owner, 2026-12-19: it showed slightly tilted
// vertical stripes). Draws the grain alone (pages/grain.html) at several sizes and correlates it
// with itself shifted by 1 to 20 grain cells in 36 directions. Noise without a direction correlates the same way in every direction; a
// stripe correlates strongly along itself. Fails when, at some shift, one direction stands out
// from the median of all directions by more than LIMIT.
//   node tests/grain.mjs [--glsl URL]   (another fragment shader, to check that the test sees stripes)
import { launch, sleep } from './chrome.mjs';
import { CELLS } from '../js/render/grain.js';

const BASE = process.env.BASE || 'http://127.0.0.1:8765/art/polyhedra/';
// the old grain stood out by 0.02 to 0.05 on an RTX A6000; this one by under 0.01
const LIMIT = 0.02;
const glsl = process.argv.includes('--glsl') ? process.argv[process.argv.indexOf('--glsl') + 1] : '';
const c = await launch({ log: true });
await c.goto(BASE + 'tests/pages/grain.html' + (glsl ? '?glsl=' + encodeURIComponent(glsl) : ''));
for (let i = 0; i < 50 && !(await c.evaluate('window.ready === true')); i++) await sleep(100);

let failed = false;
for (const size of [900, 2048, 4096]) {
  const res = await c.evaluate(`(() => {
    const size = ${size}, v = window.grain(size), cell = size / ${CELLS};
    // a window in the middle, at most 1024 pixels wide, less its mean
    const W = Math.min(1024, size - 40), x0 = (size - W) >> 1, r = new Float64Array(W * W);
    let m = 0, s = 0;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const q = v[(x0 + y) * size + x0 + x]; r[y * W + x] = q; m += q; }
    m /= r.length;
    for (let i = 0; i < r.length; i++) { r[i] -= m; s += r[i] * r[i]; }
    s /= r.length;
    const worst = [];
    for (const d of [1, 2, 3, 5, 8, 12, 20]) {
      const cs = [];
      for (let k = 0; k < 36; k++) {
        const a = k * Math.PI / 36, dx = Math.round(d * cell * Math.cos(a)), dy = Math.round(d * cell * Math.sin(a));
        if (!dx && !dy) continue;
        let acc = 0, n = 0;
        for (let y = Math.max(0, -dy); y < W - Math.max(0, dy); y += 2) for (let x = Math.max(0, -dx); x < W - Math.max(0, dx); x += 2) { acc += r[y * W + x] * r[(y + dy) * W + x + dx]; n++; }
        cs.push([acc / n / s, Math.round(a * 180 / Math.PI)]);
      }
      const sorted = cs.map(c => c[0]).sort((a, b) => a - b), med = sorted[sorted.length >> 1];
      const top = cs.reduce((b, c) => (c[0] - med > b[0] - med ? c : b));
      worst.push({ d, excess: +(top[0] - med).toFixed(3), angle: top[1], median: +med.toFixed(3) });
    }
    return worst;
  })()`);
  const bad = res.filter(w => w.excess > LIMIT);
  if (bad.length) failed = true;
  console.log(`${size}px: ` + res.map(w => `shift ${w.d}: ${w.excess >= 0 ? '+' : ''}${w.excess} at ${w.angle}°`).join(', ') + (bad.length ? '  STRIPES' : ''));
}
c.close();
console.log(failed ? 'grain: FAILED, the grain has a direction' : 'grain: all passed');
process.exit(failed ? 1 : 0);
