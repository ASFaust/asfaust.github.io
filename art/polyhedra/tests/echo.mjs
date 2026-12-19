// Renders echoes (docs/posters.md, C2, C3) for every line "name | #link | replay" of a list: the
// link sets the shape, the chain, the look and the echo (x keys); with replay, the chain's last
// step is run again live and recorded every round first (as the Echo panel's button does).
//   node tests/echo.mjs <dir> <list> [size]
import { launch, sleep } from './chrome.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [out, list, size = '1024'] = process.argv.slice(2);
const base = process.env.U || 'http://127.0.0.1:8765/art/polyhedra/';
mkdirSync(out, { recursive: true });
const c = await launch({ width: 1400, height: 900, log: false });
const settle = async (max = 2400) => {
  let calm = 0;
  for (let t = 0; t < max && calm < 3; t++) {
    await sleep(250);
    const busy = await c.evaluate(`(() => { const p = document.querySelector('.progress'); const s = document.getElementById('status'); return !p || getComputedStyle(p).opacity !== '0' || s.style.display === 'flex'; })()`);
    calm = busy === false ? calm + 1 : 0;
  }
};
for (const line of readFileSync(list, 'utf8').split('\n')) {
  const [name, hash, replay] = line.split('|').map(x => x?.trim());
  if (!name || name.startsWith('//') || !hash) continue;
  const t0 = Date.now();
  await c.goto(base + hash);
  await settle();
  await c.evaluate(`(() => { const d = document.getElementById('echo-panel'); d.open = true; d.dispatchEvent(new Event('toggle')); })()`);
  if (replay === 'replay') {
    await sleep(300);
    await c.evaluate(`document.getElementById('echo-replay').click()`);
    await sleep(500);
    await settle();
  }
  const rec = await c.evaluate(`document.getElementById('echo-recorded').textContent`);
  const url = await c.evaluate(`import('./js/ui/echo.js').then(m => m.render(${+size})).then(b => b && new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); })).catch(e => 'ERR ' + e.message)`);
  if (typeof url !== 'string' || url.startsWith('ERR')) { console.log(name, 'failed:', url, rec); continue; }
  writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  console.log(name.padEnd(16), ((Date.now() - t0) / 1000).toFixed(1) + 's', rec);
}
await c.close();
