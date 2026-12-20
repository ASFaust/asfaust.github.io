// The posters' layouts (docs/posters.md, C4–C8): for each kind, plan() lists the shapes to build,
// and arrange() places them on the page, with arrows and labels, once they are built (the operator
// graph needs to know which strings give the same shape). Everything is in pixels at 300 dpi; the
// SVG says the paper's size in millimetres, so it prints at its size.

import { OPS } from '../graph/operators.js';
import { NAMED, PLATONIC } from '../graph/names.js';

export const PAPERS = { A3: [297, 420], A2: [420, 594], A1: [594, 841], square: [500, 500] };
const DPI = 300, MM = DPI / 25.4;

export function page({ paper = 'A2', landscape = false }) {
  const [w, h] = PAPERS[paper] || PAPERS.A2;
  const [W, H] = landscape && paper !== 'square' ? [h, w] : [w, h];
  return { mmW: W, mmH: H, W: Math.round(W * MM), H: Math.round(H * MM) };
}

// all the names a shape goes by (the notations from names.js), for labels
export const NAMES = [...PLATONIC, ...NAMED.flatMap(([, items]) => items)];

const opName = o => OPS[o]?.name || o;
// a notation without double duals (dd is the identity)
const tidy = s => { let t = s; while (t.includes('dd')) t = t.replace('dd', ''); return t; };

// ---------- plans: the shapes to build ----------

export function plan(p) {
  if (p.kind === 'graph') {
    // every string up to depth operators on the seed
    const out = [{ key: p.seed, text: p.seed, depth: 0 }];
    let level = [p.seed];
    for (let d = 1; d <= p.depth; d++) {
      const next = [];
      for (const s of level) for (const o of p.ops) { const t = o + s; out.push({ key: t, text: t, depth: d, parent: s, op: o }); next.push(t); }
      level = next;
    }
    return out;
  }
  if (p.kind === 'duals') return p.shapes.flatMap(s => [{ key: s, text: s }, { key: 'd' + s, text: tidy('d' + s) || s }]);
  if (p.kind === 'table') return p.seeds.flatMap(s => p.ops.map(o => ({ key: o + s, text: o + s })));
  if (p.kind === 'spectral') return Array.from({ length: p.count }, (_, i) => ({ key: 'spectral' + (i + 1), text: p.shape, chain: [`spectral:${i + 1}${p.matrix && p.matrix !== 'adjacency' ? ':' + p.matrix : ''}`, p.after].filter(Boolean).join(',') }));
  if (p.kind === 'morph') return Array.from({ length: p.frames }, (_, i) => ({ key: 'm' + i, text: p.seed, morph: i / (p.frames - 1) }));
  // the knot's frames: the morph goes to the dual and back, cycles times round the loop
  if (p.kind === 'knot') return Array.from({ length: p.frames }, (_, i) => ({ key: 'k' + i, text: p.seed, morph: knotMorph(p, i) }));
  return [];
}

// how far the knot's i-th frame is cut towards the dual: a triangle wave, 0 at the start, 1 (the
// dual) half way through each cycle, so the loop closes on the shape it started with
export function knotMorph(p, i) {
  // no path: once from the shape to its dual (cycles × there and back, the last frame the end)
  if (p.curve === 'none') { const u = (i / Math.max(1, p.frames - 1) * p.cycles / 2) % 1.000001; return Math.round((u <= 0.5 ? 2 * u : 2 - 2 * u) * 1e4) / 1e4; }
  const u = (i / p.frames * p.cycles) % 1;
  return Math.round((u < 0.5 ? 2 * u : 2 - 2 * u) * 1e4) / 1e4;
}

// ---------- arrangements ----------

// the area below the title and above the footer
function body(pg, p) {
  const m = pg.W * 0.06, top = p.title ? pg.H * 0.13 : m, bottom = pg.H - (p.footer ? pg.H * 0.06 : m);
  return { x0: m, x1: pg.W - m, y0: top, y1: bottom };
}

// a grid of n cells in the area, as square as the area allows
function grid(n, area, cols = 0) {
  const w = area.x1 - area.x0, h = area.y1 - area.y0;
  // the column count giving the largest cells, an empty cell counted as a loss (16 as 4 × 4,
  // not 3 × 6 with two empty)
  if (!cols) {
    let best = -1;
    for (let c = 1; c <= n; c++) {
      const r = Math.ceil(n / c), size = Math.min(w / c, h / r / 1.25) * (1 - 0.5 * (c * r - n) / n);
      if (size > best) { best = size; cols = c; }
    }
  }
  const rows = Math.ceil(n / cols), cw = w / cols, ch = h / rows;
  return Array.from({ length: n }, (_, i) => ({ x: area.x0 + cw * (i % cols + 0.5), y: area.y0 + ch * (Math.floor(i / cols) + 0.5), size: Math.min(cw, ch * 0.8) * 0.86, cw, ch }));
}

export function arrange(p, built, pg) {
  // built.names: fingerprint → { text, name } of the named shapes (names.js)
  let area = body(pg, p);
  const nameOf = id => built.names.get(id)?.name;
  const out = { nodes: [], links: [], marks: [] };
  // the label: the first notation; below, the others (with the named shape's own, as kT for dtT)
  // and the name
  const label = (texts, id) => {
    const known = built.names.get(id), all = [...texts];
    if (known && !all.includes(known.text)) all.push(known.text);
    return { label: all[0], sub: [all.length > 1 ? '= ' + all.slice(1).join(' = ') : '', known?.name || ''].filter(Boolean).join('  ·  ') };
  };

  if (p.kind === 'graph') {
    // shapes merged by fingerprint; each keeps every notation that reaches it, shortest first
    const byId = new Map(), order = [];
    for (const c of plan(p)) {
      const r = built.cells.get(c.key);
      if (!r) continue;
      if (!byId.has(r.id)) { byId.set(r.id, { id: r.id, key: c.key, texts: [], depth: c.depth, nf: r.mesh.nf, parents: [] }); order.push(r.id); }
      const n = byId.get(r.id);
      if (!n.texts.includes(tidy(c.text))) n.texts.push(tidy(c.text));
      n.depth = Math.min(n.depth, c.depth);
      if (c.parent) {
        const from = built.cells.get(c.parent)?.id;
        if (from && !out.links.some(l => l.from === from && l.to === r.id && l.op === c.op)) out.links.push({ from, to: r.id, op: c.op });
      }
    }
    for (const n of byId.values()) n.texts.sort((a, b) => a.length - b.length || a.localeCompare(b));
    // d is its own inverse: a pair of d arrows is one dashed line
    if (p.dualLinks) {
      const keep = [];
      for (const l of out.links) {
        if (l.op !== 'd') { keep.push(l); continue; }
        if (!keep.some(k => k.op === 'd' && ((k.from === l.from && k.to === l.to) || (k.from === l.to && k.to === l.from)))) keep.push({ ...l, dashed: true });
      }
      out.links = keep;
    }
    // rows by depth
    const nodes = [...byId.values()];
    const rowOf = n => n.depth;
    const rows = [];
    for (const n of nodes) (rows[rowOf(n)] ||= []).push(n);
    // within a row, after the first parent's place, then by operator order
    const place = new Map();
    rows.forEach((row, r) => {
      row.forEach(n => {
        const ins = out.links.filter(l => l.to === n.id && place.has(l.from));
        n.sortKey = ins.length ? Math.min(...ins.map(l => place.get(l.from) * 100 + p.ops.indexOf(l.op))) : order.indexOf(n.id);
      });
      row.sort((a, b) => a.sortKey - b.sortKey);
      row.forEach((n, i) => place.set(n.id, i / Math.max(1, row.length)));
    });
    const w = area.x1 - area.x0, h = area.y1 - area.y0, cx = (area.x0 + area.x1) / 2, cy = (area.y0 + area.y1) / 2;
    if (p.layout === 'radial') {
      const R = Math.min(w, h) / 2 / (rows.length - 0.35);
      rows.forEach((row, r) => row.forEach((n, i) => {
        const a = -Math.PI / 2 + 2 * Math.PI * (i + (r % 2 ? 0.5 : 0)) / row.length;
        const ring = r * R, gap = r ? 2 * Math.PI * ring / row.length : 2 * R;
        Object.assign(n, { x: cx + ring * Math.cos(a), y: cy + ring * Math.sin(a), size: Math.min(R * 0.78, gap * 0.78) });
      }));
    } else if (p.layout === 'tree' && rows.length > 2) {
      // A column under each shape of the first row: each deeper shape goes in the column of its
      // first parent, its children below it, a few side by side; the seed above them all.
      const cols = rows[1], colOf = new Map(cols.map((n, i) => [n.id, i]));
      for (const row of rows.slice(2)) for (const n of row) {
        const from = out.links.filter(l => l.to === n.id && colOf.has(l.from) && l.from !== n.id).map(l => colOf.get(l.from));
        colOf.set(n.id, from.length ? Math.min(...from) : 0);
      }
      // the shapes of each column at each depth
      const at = (c, r) => rows[r].filter(n => colOf.get(n.id) === c);
      // side by side in a column: as many as keep the size largest
      const cw = w / cols.length;
      // at most two lines of one parent's children: a longer stack needs arrows past the others
      const most = Math.max(...rows.slice(2).flatMap((_, k) => cols.map((__, c) => at(c, k + 2).length)));
      let best = null;
      for (let m = Math.max(1, Math.ceil(most / 2)); m <= 6; m++) {
        const lines = 2 + rows.slice(2).reduce((a, row, k) => a + Math.max(...cols.map((_, c) => Math.ceil(at(c, k + 2).length / m))), 0);
        const S = Math.min(cw / m / 1.12, h / lines / 1.6);
        if (!best || S > best.S) best = { m, S, lines };
      }
      const { m, S } = best, lh = h / best.lines;
      Object.assign(rows[0][0], { x: area.x0 + w / 2, y: area.y0 + lh * 0.42, size: S });
      cols.forEach((n, c) => Object.assign(n, { x: area.x0 + cw * (c + 0.5), y: area.y0 + lh * 1.42, size: S }));
      let line = 2;
      for (let r = 2; r < rows.length; r++) {
        const tall = Math.max(...cols.map((_, c) => Math.ceil(at(c, r).length / m)));
        cols.forEach((_, c) => at(c, r).forEach((n, i) => {
          const k = Math.min(m, at(c, r).length - Math.floor(i / m) * m);
          Object.assign(n, { x: area.x0 + cw * c + (cw / k) * (i % m + 0.5), y: area.y0 + lh * (line + Math.floor(i / m) + 0.42), size: S });
        }));
        line += tall;
      }
    } else {
      // (a tree of one level) every shape the same size: a long row wraps onto more lines. The largest size whose lines
      // all fit, a line being 1.6 sizes high (the shape, its label and room for the arrows)
      const lines = S => rows.reduce((a, row) => a + Math.ceil(row.length * S * 1.15 / w), 0);
      let S = Math.min(w / 1.15, h / 1.6);
      while (S > 10 && lines(S) * S * 1.6 > h) S *= 0.98;
      const lh = h / lines(S);
      let line = 0;
      rows.forEach(row => {
        const per = Math.max(1, Math.floor(w / (S * 1.15))), n = Math.ceil(row.length / per);
        for (let l = 0; l < n; l++) {
          const part = row.slice(l * per, (l + 1) * per), cw = w / part.length;
          part.forEach((nd, i) => Object.assign(nd, { x: area.x0 + cw * (i + 0.5), y: area.y0 + lh * (line + 0.42), size: S }));
          line++;
        }
      });
    }
    out.nodes = nodes.map(n => ({ key: n.key, id: n.id, x: n.x, y: n.y, size: n.size, ...label(n.texts, n.id) }));
    return out;
  }

  if (p.kind === 'duals') {
    // pairs side by side, a dashed d between them; self-dual shapes once, in the middle
    const pairs = p.shapes.map(s => [s, 'd' + s]);
    const cols = pairs.length > 6 ? 2 : 1;
    const cells = grid(pairs.length, area, cols);
    pairs.forEach(([a, b], i) => {
      const c = cells[i], ra = built.cells.get(a), rb = built.cells.get(b);
      if (!ra || !rb) return;
      const size = Math.min(c.cw * 0.4, c.ch * 0.78) * 0.9;
      if (ra.id === rb.id) {
        const l = label([a], ra.id);
        out.nodes.push({ key: a, x: c.x, y: c.y, size, ...l, sub: [l.sub, 'self-dual'].filter(Boolean).join('  ·  ') });
        return;
      }
      const dx = c.cw * 0.25;
      out.nodes.push({ key: a, x: c.x - dx, y: c.y, size, ...label([a], ra.id) });
      out.nodes.push({ key: b, x: c.x + dx, y: c.y, size, ...label([tidy(b)], rb.id) });
      out.links.push({ from: a, to: b, op: 'd', dashed: true, both: true, byKey: true });
    });
    return out;
  }

  if (p.kind === 'table') {
    // a header row of operators and a header column of seeds
    const cols = p.ops.length, rows = p.seeds.length;
    const head = Math.min(area.x1 - area.x0, area.y1 - area.y0) * 0.07;
    const cw = (area.x1 - area.x0 - head) / cols, ch = Math.min((area.y1 - area.y0 - head) / rows, cw * 1.3), size = Math.min(cw, ch * 0.78) * 0.9;
    // a short table sits in the middle of the page, not at the top
    const spare = area.y1 - area.y0 - head - ch * rows;
    area = { ...area, y0: area.y0 + spare / 2 };
    p.ops.forEach((o, j) => out.marks.push({ x: area.x0 + head + cw * (j + 0.5), y: area.y0 + head * 0.55, text: o || '·', sub: o ? opName(o) : 'seed', big: true }));
    p.seeds.forEach((s, i) => {
      const name = PLATONIC.find(([k]) => k === s)?.[1] || s;
      out.marks.push({ x: area.x0 + head * 0.45, y: area.y0 + head + ch * (i + 0.45), text: s, sub: name, big: true, vertical: true });
      p.ops.forEach((o, j) => {
        const r = built.cells.get(o + s);
        if (r) out.nodes.push({ key: o + s, x: area.x0 + head + cw * (j + 0.5), y: area.y0 + head + ch * (i + 0.42), size, ...label([o + s], r.id) });
      });
    });
    return out;
  }

  if (p.kind === 'spectral') {
    // a graph has only so many starts; past them the index comes round again, so a start whose
    // shape was seen already is left out
    const seen = new Set(), kept = [];
    plan(p).forEach((c, i) => {
      const r = built.cells.get(c.key);
      if (!r) return;
      const sig = Array.from(r.pos.slice(0, 12), v => Math.abs(v).toFixed(3)).join();
      if (seen.has(sig)) return;
      seen.add(sig);
      kept.push({ c, i });
    });
    const cells = grid(kept.length, area);
    kept.forEach(({ c, i }, j) => out.nodes.push({ key: c.key, x: cells[j].x, y: cells[j].y, size: cells[j].size, label: String(i + 1), sub: '' }));
    return out;
  }

  if (p.kind === 'knot') {
    // one picture, as large as the page allows
    const size = Math.min(area.x1 - area.x0, (area.y1 - area.y0) * 0.95);
    out.nodes.push({ key: 'knot', x: (area.x0 + area.x1) / 2, y: (area.y0 + area.y1) / 2, size, label: '', sub: '' });
    return out;
  }

  if (p.kind === 'morph') {
    // the frames in reading order, an arrow from each to the next; the exact ones named
    const cells = grid(p.frames, area, p.cols || 0);
    const special = { 0: p.seed, 0.25: 't' + p.seed, 0.5: 'a' + p.seed, 0.75: 'td' + p.seed, 1: 'd' + p.seed };
    plan(p).forEach((c, i) => {
      const r = built.cells.get(c.key);
      if (!r) return;
      const t = Math.round(c.morph * 1e6) / 1e6, text = special[t];
      out.nodes.push({ key: c.key, x: cells[i].x, y: cells[i].y, size: cells[i].size, ...(text ? label([text], r.id) : { label: '', sub: '' }) });
      // an arrow to the next frame on the same line
      if (c.morph === 1) out.fields = { dual: built.names.get(r.id)?.name };
      if (i && Math.abs(cells[i - 1].y - cells[i].y) < 1) out.links.push({ from: plan(p)[i - 1].key, to: c.key, op: '', byKey: true, quiet: true, straight: true });
    });
    return out;
  }
  return out;
}

// ---------- SVG ----------

// a title's fields: {ops} the operators' letters and names, {seed} and {shape} the shapes' names
export function fill(text, p, fields = {}) {
  const nameOf = t => NAMES.find(([k]) => k === t)?.[1] || t;
  const ops = (Array.isArray(p.ops) ? p.ops : []).filter(Boolean);
  return String(text)
    .replace('{ops}', ops.map(o => `${o} ${opName(o)}`).join(' · '))
    .replace('{seed}', nameOf(p.seed)).replace('{shape}', nameOf(p.shape))
    .replace('{dual}', fields.dual || nameOf(tidy('d' + p.seed)));
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// the label's font size under a shape, and how far below the shape's centre the labels end, less
// half the shape (an arrow down starts that much lower)
const labelFont = (n, s) => Math.max(s * 0.011, Math.min(s * 0.02, n.size * 0.11));
let labelHeight = () => 0;

// images: key → data URL; theme: { bg, ink, soft }
export function svg(p, pg, poster, images, theme) {
  const { W, H } = pg, s = Math.min(W, H);
  const serif = "'Source Serif 4', 'Source Serif Pro', Georgia, 'Times New Roman', serif";
  const sans = "'Source Sans 3', 'Source Sans Pro', 'Helvetica Neue', Arial, sans-serif";
  const at = key => poster.nodes.find(n => n.key === key || n.id === key);
  // a halo of the paper's colour round the labels, so a line passing behind does not cross them
  const halo = f => ` stroke="${theme.bg}" stroke-width="${(f * 0.3).toFixed(1)}" stroke-linejoin="round" paint-order="stroke"`;
  labelHeight = n => (n.label ? labelFont(n, s) * (n.sub ? 2.4 : 1.4) : 0);
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${pg.mmW}mm" height="${pg.mmH}mm" viewBox="0 0 ${W} ${H}">`);
  parts.push(`<defs><marker id="head" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="${(s * 0.011).toFixed(1)}" markerHeight="${(s * 0.011).toFixed(1)}" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${theme.soft}"/></marker></defs>`);
  parts.push(`<rect width="${W}" height="${H}" fill="${theme.bg}"/>`);
  if (p.title) parts.push(`<text x="${W / 2}" y="${H * 0.075}" text-anchor="middle" font-family="${serif}" font-size="${s * 0.048}" fill="${theme.ink}" letter-spacing="${s * 0.001}">${esc(fill(p.title, p, poster.fields))}</text>`);
  if (p.subtitle) parts.push(`<text x="${W / 2}" y="${H * 0.075 + s * 0.04}" text-anchor="middle" font-family="${sans}" font-size="${s * 0.017}" fill="${theme.soft}">${esc(fill(p.subtitle, p, poster.fields))}</text>`);
  // What links must keep off: every picture (a circle) and every label (a box). A link picks the
  // bend whose curve passes through the fewest of them, and its operator's circle the place on
  // the curve clear of them and of the other circles.
  const boxes = poster.nodes.flatMap(n => {
    const f = labelFont(n, s), top = n.y + n.size * 0.5, wl = Math.max(String(n.label).length * f * 0.55, String(n.sub || '').length * f * 0.62 * 0.52);
    return [{ n, cx: n.x, cy: n.y, r: n.size * 0.46 }, ...(n.label ? [{ n, x0: n.x - wl / 2, x1: n.x + wl / 2, y0: top, y1: top + labelHeight(n) }] : [])];
  });
  const inside = (x, y, pad, skip) => boxes.some(o => !skip.includes(o.n) && (o.r !== undefined ? Math.hypot(x - o.cx, y - o.cy) < o.r + pad : x > o.x0 - pad && x < o.x1 + pad && y > o.y0 - pad && y < o.y1 + pad));
  const quad = (x1, y1, mx, my, x2, y2, t) => [(1 - t) ** 2 * x1 + 2 * t * (1 - t) * mx + t * t * x2, (1 - t) ** 2 * y1 + 2 * t * (1 - t) * my + t * t * y2];
  const circles = [], opR = s * 0.012;
  for (const l of poster.links) {
    const a = at(l.from), b = at(l.to);
    if (!a || !b) continue;
    // from below the label when the arrow goes down, else from the picture's edge
    const ax = a.x, ay = b.y > a.y + a.size * 0.6 ? a.y + labelHeight(a) : a.y, bx = b.x, by = a.y > b.y + b.size * 0.6 ? b.y + labelHeight(b) : b.y;
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const ra = l.straight ? a.size * 0.55 : a.size * 0.5, rb = l.straight ? b.size * 0.55 : b.size * 0.5;
    if (len < ra + rb + 4) continue;
    const x1 = ax + ux * ra, y1 = ay + uy * ra, x2 = bx - ux * rb, y2 = by - uy * rb;
    // straight down a level; others bow out to one side, so the two directions do not overlap
    const base = l.straight ? 0 : Math.abs(uy) > 0.85 && dy > 0 ? 0.04 : Math.abs(uy) < 0.2 ? 0.3 : 0.16;
    const ctrl = bend => [(x1 + x2) / 2 - uy * len * bend, (y1 + y2) / 2 + ux * len * bend];
    let best = { bend: base, cost: Infinity };
    for (const bend of l.straight ? [0] : [base, -base, 0.1, -0.1, 0.22, -0.22, 0.32, -0.32, 0.45, -0.45]) {
      const [mx, my] = ctrl(bend);
      let cost = 0;
      for (let k = 1; k < 24; k++) { const [x, y] = quad(x1, y1, mx, my, x2, y2, k / 24); if (inside(x, y, s * 0.004, [a, b])) cost++; }
      cost += Math.abs(bend - base) * 2;
      if (cost < best.cost) best = { bend, cost };
    }
    const [mx, my] = ctrl(best.bend);
    const w = s * (l.quiet ? 0.0012 : 0.0016);
    const dash = l.dashed ? ` stroke-dasharray="${s * 0.006} ${s * 0.005}"` : '';
    const heads = l.dashed ? '' : (l.both ? ' marker-start="url(#head)" marker-end="url(#head)"' : ' marker-end="url(#head)"');
    parts.push(`<path d="M${x1.toFixed(1)},${y1.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="none" stroke="${theme.soft}" stroke-width="${w.toFixed(1)}"${dash}${heads}/>`);
    if (l.op) {
      // the operator's letter on the curve, as near its middle as is clear
      let place = null;
      for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.2, 0.8]) {
        const [x, y] = quad(x1, y1, mx, my, x2, y2, t);
        if (inside(x, y, opR, []) || circles.some(c => Math.hypot(c.x - x, c.y - y) < 2.4 * opR)) continue;
        place = { x, y }; break;
      }
      place ||= (([x, y]) => ({ x, y }))(quad(x1, y1, mx, my, x2, y2, 0.5));
      circles.push({ ...place, op: l.op, w });
    }
  }
  // the operators' circles over all the links
  for (const c of circles) {
    parts.push(`<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${opR.toFixed(1)}" fill="${theme.bg}" stroke="${theme.soft}" stroke-width="${(c.w * 0.8).toFixed(1)}"/>`);
    parts.push(`<text x="${c.x.toFixed(1)}" y="${(c.y + opR * 0.36).toFixed(1)}" text-anchor="middle" font-family="${serif}" font-style="italic" font-size="${(opR * 1.15).toFixed(1)}" fill="${theme.ink}">${esc(c.op)}</text>`);
  }
  for (const n of poster.nodes) {
    const img = images.get(n.key);
    if (img) parts.push(`<image x="${(n.x - n.size / 2).toFixed(1)}" y="${(n.y - n.size / 2).toFixed(1)}" width="${n.size.toFixed(1)}" height="${n.size.toFixed(1)}" xlink:href="${img}" href="${img}"/>`);
    const f = labelFont(n, s);
    if (n.label) parts.push(`<text x="${n.x.toFixed(1)}" y="${(n.y + n.size * 0.5 + f * 1.05).toFixed(1)}" text-anchor="middle" font-family="${serif}" font-size="${f.toFixed(1)}" fill="${theme.ink}"${halo(f)}>${esc(n.label)}</text>`);
    if (n.sub) parts.push(`<text x="${n.x.toFixed(1)}" y="${(n.y + n.size * 0.5 + f * 2.1).toFixed(1)}" text-anchor="middle" font-family="${sans}" font-size="${(f * 0.62).toFixed(1)}" fill="${theme.soft}"${halo(f * 0.62)}>${esc(n.sub)}</text>`);
  }
  for (const m of poster.marks) {
    const f = s * 0.022;
    parts.push(`<text x="${m.x.toFixed(1)}" y="${m.y.toFixed(1)}" text-anchor="middle" font-family="${serif}" font-style="italic" font-size="${f.toFixed(1)}" fill="${theme.ink}">${esc(m.text)}</text>`);
    if (m.sub) parts.push(`<text x="${m.x.toFixed(1)}" y="${(m.y + f * 0.85).toFixed(1)}" text-anchor="middle" font-family="${sans}" font-size="${(f * 0.45).toFixed(1)}" fill="${theme.soft}">${esc(m.sub)}</text>`);
  }
  if (p.footer) parts.push(`<text x="${W / 2}" y="${H - H * 0.025}" text-anchor="middle" font-family="${sans}" font-size="${s * 0.011}" fill="${theme.soft}">${esc(p.footer)}</text>`);
  parts.push('</svg>');
  return parts.join('\n');
}
