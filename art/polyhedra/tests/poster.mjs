// Makes posters (poster.html) for every line "name | #settings" of a list and saves each as SVG
// and PNG:  node tests/poster.mjs <dir> <list>
import { launch, sleep } from './chrome.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [out, list] = process.argv.slice(2);
const base = (process.env.U || 'http://127.0.0.1:8765/art/polyhedra/') + 'poster.html';
mkdirSync(out, { recursive: true });
const c = await launch({ width: 1400, height: 1000, log: true });
for (const line of readFileSync(list, 'utf8').split('\n')) {
  const [name, hash] = line.split('|').map(x => x?.trim());
  if (!name || name.startsWith('//')) continue;
  const t0 = Date.now();
  await c.goto(base + (hash || ''));
  await sleep(1500);
  const r = await c.evaluate(`window.poster.make().then(() => document.getElementById('q-note').textContent, e => 'ERR ' + e.message)`);
  const svg = await c.evaluate(`window.poster.svg()`);
  if (!svg) { console.log(name, 'failed:', r); continue; }
  writeFileSync(`${out}/${name}.svg`, svg);
  const png = await c.evaluate(`window.poster.png()`);
  writeFileSync(`${out}/${name}.png`, Buffer.from(png.split(',')[1], 'base64'));
  console.log(name.padEnd(14), ((Date.now() - t0) / 1000).toFixed(1) + 's', r);
}
await c.close();
