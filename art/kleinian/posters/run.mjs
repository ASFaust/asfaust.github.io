// Runs the depth-first search of the Kleinian limit set web app (art/kleinian/js) headless.
// usage: node run.mjs spec.json outprefix
//   spec: { ta, tb, comm, altroot, symm, neck, clip, levmax, eps (px), w, h (px), cx, cy, center, k, fitBox, timeLimit (s) }
//   writes outprefix.seg (float32 x0,y0,x1,y1), outprefix.code (uint32), outprefix.json (view, stats)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
const APP = '../js/';
const { search, measure } = await import(APP + 'dfs.js');
const { parse, grandma } = await import(APP + 'group.js');
const { QL } = await import(APP + 'dfs.js');

if (!isMainThread) {
  const p = workerData;
  const segs = [], codes = [];
  const stats = search(p, (seg, code, n) => { if (n) { segs.push(seg.slice(0, 4 * n)); codes.push(code.slice(0, n)); } },
    { timeLimit: p.timeLimit, batch: 65536, flushMs: 1e9 });
  const S = new Float32Array(stats.segments * 4), C = new Uint32Array(stats.segments);
  let o = 0; for (let i = 0; i < segs.length; i++) { S.set(segs[i], 4 * o); C.set(codes[i], o); o += codes[i].length; }
  parentPort.postMessage({ stats, S, C }, [S.buffer, C.buffer]);
} else {
  const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const out = process.argv[3];
  const g = { ta: parse(spec.ta), tb: parse(spec.tb), comm: spec.comm || 'free', altroot: !!spec.altroot, symm: !!spec.symm,
    neck: spec.neck !== false, clip: !!spec.clip, levmax: spec.levmax || 1000 };
  const m = measure(g);
  // canvas w × h px. The view centre (cx, cy) lands on canvas point spec.center (default: the middle),
  // at spec.k px per unit, or fitted into spec.fitBox [bw, bh] px from the measured frame.
  const f = m && m.frame, mg = spec.fitMargin || 1.0;
  const [px, py] = spec.center || [spec.w / 2, spec.h / 2];
  const cx = spec.cx ?? (f.x0 + f.x1) / 2, cy = spec.cy ?? (f.y0 + f.y1) / 2;
  const [bw, bh] = spec.fitBox || [spec.w, spec.h];
  const k = spec.k || Math.min(bw / (f.x1 - f.x0), bh / (f.y1 - f.y0)) / mg;
  const v = { cx, cy, k };
  const view = { x0: cx - px / k, y0: cy + py / k, k, w: spec.w, h: spec.h };
  let sphere = null;
  if (spec.quinc) {
    const r0 = Math.max(f.x1 - f.x0, f.y1 - f.y0, 1e-9) / 2;
    sphere = { cx: spec.sph?.[0] ?? (f.x0 + f.x1) / 2, cy: spec.sph?.[1] ?? (f.y0 + f.y1) / 2, r: (spec.sph?.[2] ?? r0) * 10 ** (spec.ssize || 0) };
    // one square [-QL, QL]² on a w × w canvas
    Object.assign(view, { x0: -QL, y0: QL, k: spec.w / (2 * QL), w: spec.w, h: spec.w });
    v.sphere = sphere;
  }
  const params = { ...g, view, sphere, bound: m ? m.bound : null, eps: spec.eps || 0.6, timeLimit: (spec.timeLimit || 600) * 1000 };
  const res = await Promise.all([0, 1, 2, 3].map(root => new Promise((ok, bad) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { ...params, root } });
    w.on('message', ok); w.on('error', bad);
  })));
  const n = res.reduce((s, r) => s + r.C.length, 0);
  const fs1 = fs.openSync(out + '.seg', 'w'), fs2 = fs.openSync(out + '.code', 'w');
  const order = [0, 3, 2, 1].map(i => res[i]);
  for (const r of order) { fs.writeSync(fs1, Buffer.from(r.S.buffer)); fs.writeSync(fs2, Buffer.from(r.C.buffer)); }
  fs.closeSync(fs1); fs.closeSync(fs2);
  const info = { gens: grandma(g.ta, g.tb, g).slice(0, 2), ta: g.ta, tb: g.tb, counts: order.map(r => r.C.length), view: v, frame: m && m.frame, w: spec.w, h: spec.h, segments: n, done: res.every(r => r.stats.done),
    levmaxHits: res.reduce((s, r) => s + r.stats.levmaxHits, 0), ms: Math.max(...res.map(r => r.stats.ms)) };
  fs.writeFileSync(out + '.json', JSON.stringify(info));
  console.log(out, JSON.stringify(info));
}
