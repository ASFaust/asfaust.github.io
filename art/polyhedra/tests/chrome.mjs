// Headless Chrome for the page tests, driven over the DevTools protocol (no packages needed).
//   const c = await launch(); await c.goto(url); await c.evaluate('1 + 1'); c.close();
// Environment: CHROME, the browser (default google-chrome); CHROME_FLAGS, its flags (default
// software WebGL; on Linux with a GPU: --use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist).
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function launch({ width = 1400, height = 900, log = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'polyhedra-chrome-'));
  // a port of its own, so a Chrome left over from another run is never the one driven
  const port = 9400 + Math.floor(Math.random() * 500);
  const flags = process.env.CHROME_FLAGS ? process.env.CHROME_FLAGS.split(' ') : ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'];
  const chrome = spawn(process.env.CHROME || 'google-chrome', [...flags, '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, `--window-size=${width},${height}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let tabs;
  for (let i = 0; i < 50 && !tabs; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(200); } }
  const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (!log) return;
    if (m.method === 'Runtime.consoleAPICalled') console.log('console.' + m.params.type, m.params.args.map(a => a.value ?? a.description).join(' '));
    if (m.method === 'Runtime.exceptionThrown') console.log('EXCEPTION', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded') console.log('log', m.params.entry.level, m.params.entry.text, m.params.entry.url || '');
  };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const evaluate = async ex => {
    const r = await send('Runtime.evaluate', { expression: ex, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };
  return {
    send, evaluate,
    // a fresh load, even when only the hash differs
    async goto(url) { await send('Page.navigate', { url: 'about:blank' }); await sleep(100); await send('Page.navigate', { url }); },
    async screenshot() { return Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'); },
    close() { ws.close(); chrome.kill(); },
  };
}
