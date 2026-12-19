// Saves the Blender scene (render/blender.js) for every line of a list of links, as the Save
// Blender scene button would: node tests/blender.mjs outdir [list] [size] [samples]
// Then render each: blender -b --python outdir/name.py -- --render outdir/name.png
import { launch, sleep } from './chrome.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [out, list = new URL('shots.txt', import.meta.url).pathname, size = '512', samples = '64'] = process.argv.slice(2);
const base = process.env.U || 'http://127.0.0.1:8765/art/polyhedra/';
mkdirSync(out, { recursive: true });
const c = await launch({ width: 900, height: 900, log: false });
for (const line of readFileSync(list, 'utf8').split('\n')) {
  const m = line.match(/^(\S+)\s+(#\S+)/);
  if (!m) continue;
  await c.goto(base + m[2]);
  // settled: the shape is built and no optimizer runs (the progress bar is hidden), twice in a row,
  // as in shots.mjs
  let calm = 0;
  for (let t = 0; t < 120 && calm < 3; t++) {
    await sleep(250);
    const busy = await c.evaluate(`(() => { const p = document.querySelector('.progress'); const s = document.getElementById('status');
      return !p || getComputedStyle(p).opacity !== '0' || s.style.display === 'flex'; })()`);
    calm = busy === false ? calm + 1 : 0;
  }
  await sleep(400);
  const py = await c.evaluate(`import('./js/ui/state.js').then(s => import('./js/render/blender.js').then(b => b.blenderScene(s.viewer, { size: ${+size}, samples: ${+samples}, denoise: true, transparent: false, title: ${JSON.stringify(m[1])} })))`);
  writeFileSync(`${out}/${m[1]}.py`, py);
  console.log(m[1]);
}
await c.close();
