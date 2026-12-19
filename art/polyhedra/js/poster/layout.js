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
  return [];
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
  cols = cols || Math.max(1, Math.round(Math.sqrt(n * w / h)));
  const rows = Math.ceil(n / cols), cw = w / cols, ch = h / rows;
  return Array.from({ length: n }, (_, i) => ({ x: area.x0 + cw * (i % cols + 0.5), y: area.y0 + ch * (Math.floor(i / cols) + 0.5), size: Math.min(cw, ch * 0.8) * 0.86, cw, ch }));
}

export function arrange(p, built, pg) {
  const area = body(pg, p), nameOf = id => built.names.get(id);
  const out = { nodes: [], links: [], marks: [] };
  const label = (texts, id) => {
    const name = nameOf(id);
    return { label: texts[0], sub: [texts.length > 1 ? '= ' + texts.slice(1).join(' = ') : '', name || ''].filter(Boolean).join('  ·  ') };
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
    // rows: by depth (tree, radial) or by number of faces
    const nodes = [...byId.values()];
    const rowOf = p.layout === 'faces' ? (() => { const fs = [...new Set(nodes.map(n => n.nf))].sort((a, b) => a - b); return n => fs.indexOf(n.nf); })() : n => n.depth;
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
    } else {
      const rh = h / rows.length;
      rows.forEach((row, r) => row.forEach((n, i) => {
        const cw = w / row.length;
        Object.assign(n, { x: area.x0 + cw * (i + 0.5), y: area.y0 + rh * (r + 0.42), size: Math.min(cw * 0.86, rh * 0.62) });
      }));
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
        out.nodes.push({ key: a, x: c.x, y: c.y, size, ...label([a], ra.id), sub: [nameOf(ra.id), 'self-dual'].filter(Boolean).join('  ·  ') });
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
    const cw = (area.x1 - area.x0 - head) / cols, ch = (area.y1 - area.y0 - head) / rows, size = Math.min(cw, ch * 0.78) * 0.9;
    p.ops.forEach((o, j) => out.marks.push({ x: area.x0 + head + cw * (j + 0.5), y: area.y0 + head * 0.55, text: o || '·', sub: o ? opName(o) : 'seed', big: true }));
    p.seeds.forEach((s, i) => {
      const name = PLATONIC.find(([k]) => k === s)?.[1] || s;
      out.marks.push({ x: area.x0 + head * 0.45, y: area.y0 + head + ch * (i + 0.45), text: s, sub: name, big: true, vertical: true });
      p.ops.forEach((o, j) => {
        const r = built.cells.get(o + s);
        if (r) out.nodes.push({ key: o + s, x: area.x0 + head + cw * (j + 0.5), y: area.y0 + head + ch * (i + 0.42), size, label: o + s, sub: nameOf(r.id) || '' });
      });
    });
    return out;
  }

  if (p.kind === 'spectral') {
    const cells = grid(p.count, area);
    plan(p).forEach((c, i) => { if (built.cells.get(c.key)) out.nodes.push({ key: c.key, x: cells[i].x, y: cells[i].y, size: cells[i].size, label: String(i + 1), sub: '' }); });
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
      out.nodes.push({ key: c.key, x: cells[i].x, y: cells[i].y, size: cells[i].size, label: text || '', sub: text ? (nameOf(r.id) || '') : '' });
      if (i) out.links.push({ from: plan(p)[i - 1].key, to: c.key, op: '', byKey: true, quiet: true });
    });
    return out;
  }
  return out;
}

// ---------- SVG ----------

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// images: key → data URL; theme: { bg, ink, soft }
export function svg(p, pg, poster, images, theme) {
  const { W, H } = pg, s = Math.min(W, H);
  const serif = "'Source Serif 4', 'Source Serif Pro', Georgia, 'Times New Roman', serif";
  const sans = "'Source Sans 3', 'Source Sans Pro', 'Helvetica Neue', Arial, sans-serif";
  const at = key => poster.nodes.find(n => n.key === key || n.id === key);
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${pg.mmW}mm" height="${pg.mmH}mm" viewBox="0 0 ${W} ${H}">`);
  parts.push(`<defs><marker id="head" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="${(s * 0.0022).toFixed(1)}" markerHeight="${(s * 0.0022).toFixed(1)}" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${theme.soft}"/></marker></defs>`);
  parts.push(`<rect width="${W}" height="${H}" fill="${theme.bg}"/>`);
  if (p.title) parts.push(`<text x="${W / 2}" y="${H * 0.075}" text-anchor="middle" font-family="${serif}" font-size="${s * 0.048}" fill="${theme.ink}" letter-spacing="${s * 0.001}">${esc(p.title)}</text>`);
  if (p.subtitle) parts.push(`<text x="${W / 2}" y="${H * 0.075 + s * 0.04}" text-anchor="middle" font-family="${sans}" font-size="${s * 0.017}" fill="${theme.soft}">${esc(p.subtitle)}</text>`);
  // links first, under the shapes
  for (const l of poster.links) {
    const a = at(l.from), b = at(l.to);
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const ra = a.size * 0.5, rb = b.size * 0.5;
    if (len < ra + rb + 4) continue;
    // straight down a level; others bow out to one side, so the two directions do not overlap
    const bend = Math.abs(uy) > 0.85 && dy > 0 ? 0.04 : 0.16;
    const x1 = a.x + ux * ra, y1 = a.y + uy * ra, x2 = b.x - ux * rb, y2 = b.y - uy * rb;
    const mx = (x1 + x2) / 2 - uy * len * bend, my = (y1 + y2) / 2 + ux * len * bend;
    const w = s * (l.quiet ? 0.0012 : 0.0016);
    const dash = l.dashed ? ` stroke-dasharray="${s * 0.006} ${s * 0.005}"` : '';
    const heads = l.dashed ? '' : (l.both ? ' marker-start="url(#head)" marker-end="url(#head)"' : ' marker-end="url(#head)"');
    parts.push(`<path d="M${x1.toFixed(1)},${y1.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="none" stroke="${theme.soft}" stroke-width="${w.toFixed(1)}"${dash}${heads}/>`);
    if (l.op) {
      // the operator's letter on the curve's middle (a quadratic's point at ½)
      const lx = 0.25 * x1 + 0.5 * mx + 0.25 * x2, ly = 0.25 * y1 + 0.5 * my + 0.25 * y2, r = s * 0.012;
      parts.push(`<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="${r.toFixed(1)}" fill="${theme.bg}" stroke="${theme.soft}" stroke-width="${(w * 0.8).toFixed(1)}"/>`);
      parts.push(`<text x="${lx.toFixed(1)}" y="${(ly + r * 0.36).toFixed(1)}" text-anchor="middle" font-family="${serif}" font-style="italic" font-size="${(r * 1.15).toFixed(1)}" fill="${theme.ink}">${esc(l.op)}</text>`);
    }
  }
  for (const n of poster.nodes) {
    const img = images.get(n.key);
    if (img) parts.push(`<image x="${(n.x - n.size / 2).toFixed(1)}" y="${(n.y - n.size / 2).toFixed(1)}" width="${n.size.toFixed(1)}" height="${n.size.toFixed(1)}" xlink:href="${img}" href="${img}"/>`);
    const f = Math.max(s * 0.011, Math.min(s * 0.02, n.size * 0.11));
    if (n.label) parts.push(`<text x="${n.x.toFixed(1)}" y="${(n.y + n.size * 0.5 + f * 1.05).toFixed(1)}" text-anchor="middle" font-family="${serif}" font-size="${f.toFixed(1)}" fill="${theme.ink}">${esc(n.label)}</text>`);
    if (n.sub) parts.push(`<text x="${n.x.toFixed(1)}" y="${(n.y + n.size * 0.5 + f * 2.1).toFixed(1)}" text-anchor="middle" font-family="${sans}" font-size="${(f * 0.62).toFixed(1)}" fill="${theme.soft}">${esc(n.sub)}</text>`);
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
