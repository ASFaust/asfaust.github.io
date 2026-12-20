// Renders a list of links to PNGs in one headless Chrome: the canvas only, after the shape has
// settled. For comparing renders before and after a change (tests/compare.py), and for looking at
// looks side by side.
//   python3 -m http.server 8765                       (in the repo's root)
//   node tests/shots.mjs OUT_DIR [list.txt]           (default list: tests/shots.txt)
// Each line of the list is `name  #hash` (blank lines and # comments skipped). Environment:
// CHROME (the browser, default google-chrome), CHROME_FLAGS (default: software WebGL; for a GPU
// on Linux: --use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist), BASE (the page's URL).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [out, listFile = join(here, 'shots.txt')] = process.argv.slice(2);
if (!out) { console.error('usage: node tests/shots.mjs OUT_DIR [list.txt]'); process.exit(2); }
mkdirSync(out, { recursive: true });
const BASE = process.env.BASE || 'http://127.0.0.1:8765/art/polyhedra/';
const list = readFileSync(listFile, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//'))
  .map(l => { const i = l.search(/\s/); return [l.slice(0, i), l.slice(i).trim()]; });

const dir = mkdtempSync(join(tmpdir(), 'polyhedra-chrome-'));
const port = 9400 + Math.floor(Math.random() * 500);
const flags = process.env.CHROME_FLAGS ? process.env.CHROME_FLAGS.split(' ') : ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'];
const chrome = spawn(process.env.CHROME || 'google-chrome', [...flags, '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--window-size=1400,900', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let tabs;
for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') console.log('EXCEPTION', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('console.error', m.params.args.map(a => a.value ?? a.description).join(' '));
};
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async ex => (await send('Runtime.evaluate', { expression: ex, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });

for (const [name, hash] of list) {
  await send('Page.navigate', { url: 'about:blank' });
  await sleep(100);
  await send('Page.navigate', { url: BASE + hash });
  // settled: the shape is built and no optimizer runs (the progress bar is hidden), twice in a row
  let calm = 0;
  for (let t = 0; t < 120 && calm < 3; t++) {
    await sleep(250);
    const busy = await evaluate(`(() => { const p = document.querySelector('.progress'); const s = document.getElementById('status');
      return !p || getComputedStyle(p).opacity !== '0' || s.style.display === 'flex'; })()`);
    calm = busy === false ? calm + 1 : 0;
  }
  await sleep(400);
  const png = await evaluate(`document.getElementById('canvas').toDataURL('image/png')`);
  if (!png) { console.log(name, 'no picture'); continue; }
  writeFileSync(join(out, name + '.png'), Buffer.from(png.split(',')[1], 'base64'));
  console.log(name);
}
ws.close(); chrome.kill();
process.exit(0);
