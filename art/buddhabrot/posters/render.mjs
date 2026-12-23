// node render.mjs params.json out_prefix [cores]
import { Worker as NW } from 'node:worker_threads';
import fs from 'node:fs';
const cores = +(process.argv[4] || 20);
Object.defineProperty(globalThis, 'navigator', { value: { hardwareConcurrency: cores }, configurable: true });
globalThis.Worker = class {
  constructor() {
    this.w = new NW(new URL('./boot.mjs', import.meta.url));
    this.w.on('message', d => this.onmessage && this.onmessage({ data: d }));
    this.w.on('error', e => this.onerror && this.onerror({ message: e.message, preventDefault() {} }));
  }
  postMessage(m, t) { this.w.postMessage(m, t || []); }
  terminate() { this.w.terminate(); }
};
globalThis.histogramMemory = 40e9;   // the page keeps to 768 MB of histograms; at print size that is one worker
const { DEFAULTS } = await import('../js/state.js');
const { compute, killPool } = await import('../js/compute.js');
const p = Object.assign({}, DEFAULTS, JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
let name = '', lo = 0, hi = 0, total = 1, done = 0, last = 0;
const t0 = Date.now();
const ui = {
  stage(n, l, h, t) { name = n; lo = l; hi = h; total = t || 1; done = 0; },
  progress(n) { done += n; const now = Date.now(); if (now - last > 15000) { last = now; console.log(`${((now - t0) / 1000).toFixed(0)}s ${name} ${(lo + (hi - lo) * done / total).toFixed(1)}%`); } },
  live() { return true; }
};
const r = await compute(p, ui);
killPool();
const out = process.argv[3];
fs.writeFileSync(out + '.f32', Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength));
fs.writeFileSync(out + '.json', JSON.stringify({ p, res: r.res, b: r.b, total: r.total, norm: r.norm, bands: r.bands, metro: r.metro, hits: r.hits, backward: r.backward, secs: (Date.now() - t0) / 1000 }));
console.log('done', out, ((Date.now() - t0) / 1000).toFixed(1) + 's');
process.exit(0);
