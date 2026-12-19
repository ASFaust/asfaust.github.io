// Builds and realizes the shapes of a poster, one after another, off the main thread.
//   in:  { cells: [{ key, text, chain, morph }], maxEdges }   chain: the URL's m (e.g.
//        'canonical'); with morph (a number from 0 to 1) the cell is text, realized by the chain,
//        cut by its dual's planes that deep (morph.js)
//   out: { type: 'cell', key, mesh, symmetry, pos, id }  id: the fingerprint (fingerprint.js)
//        { type: 'error', key, message }
//        { type: 'done' }

import { describe } from '../graph/notation.js';
import { faceCensus } from '../graph/mesh.js';
import { Session } from '../realize/pipeline.js';
import { parseSteps, message } from '../realize/chain.js';
import { fitMatrices, pointGroup, views, automorphisms } from '../graph/symmetry.js';
import { fingerprint } from './fingerprint.js';
import { topology } from '../graph/mesh.js';
import { flatten } from '../realize/canonical.js';
import { morph } from './morph.js';

// the realized shape of a text and chain, kept for the morph's frames
const bases = new Map();
function base(text, chain, maxEdges) {
  const k = text + '|' + chain;
  if (!bases.has(k)) {
    const S = new Session(text, { maxEdges });
    S.symmetries();
    for (const step of parseSteps(chain).map(message)) S.run(step);
    bases.set(k, S);
  }
  return bases.get(k);
}

function morphCell(c, maxEdges) {
  const S = base(c.text, c.chain ?? 'canonical', maxEdges);
  const P = morph(S.P, c.morph), flat = flatten(P);
  const sym = automorphisms(P, topology(P));
  const mesh = {
    fv: flat.fv, fo: flat.fo, edges: flat.edges, ftags: P.ftags, ntags: P.ntags,
    nv: P.nv, ne: P.ne, nf: P.nf, census: faceCensus(P), desc: '', pos: Float32Array.from(P.pos),
  };
  const group = pointGroup(fitMatrices(P.pos, sym.maps).Rs);
  const symmetry = { group, order: sym.maps.length, faceOrbit: sym.faceOrbit, nFaceOrbits: sym.nFaceOrbits, views: views(P, sym.maps, sym.faceOrbit) };
  return { type: 'cell', key: c.key, mesh, symmetry, pos: mesh.pos, id: fingerprint(P) };
}

self.onmessage = e => {
  // { names: [[text, name]] }: the fingerprints of named shapes, for labels (the map only, no
  // realization)
  if (e.data.names) {
    const out = [];
    for (const [text, name] of e.data.names) {
      try { out.push([fingerprint(new Session(text).P), { text, name }]); } catch { /* not buildable here */ }
    }
    self.postMessage({ type: 'names', names: out });
    return;
  }
  const { cells, maxEdges = 60000 } = e.data;
  for (const c of cells) {
    try {
      if (c.morph !== undefined) { self.postMessage(morphCell(c, maxEdges)); continue; }
      const S = new Session(c.text, { maxEdges });
      const { P, flat } = S;
      const sym = S.symmetries();
      for (const step of parseSteps(c.chain ?? 'canonical').map(message)) S.run(step);
      const mesh = {
        fv: flat.fv, fo: flat.fo, edges: flat.edges, ftags: P.ftags, ntags: P.ntags,
        nv: P.nv, ne: P.ne, nf: P.nf, census: faceCensus(P), desc: describe(S.parsed), pos: Float32Array.from(P.pos),
      };
      const group = pointGroup(fitMatrices(S.built, sym.maps).Rs);
      const symmetry = { group, order: sym.maps.length, faceOrbit: sym.faceOrbit, nFaceOrbits: sym.nFaceOrbits, views: views(P, sym.maps, sym.faceOrbit) };
      self.postMessage({ type: 'cell', key: c.key, mesh, symmetry, pos: mesh.pos, id: fingerprint(P) });
    } catch (err) {
      self.postMessage({ type: 'error', key: c.key, message: err.message });
    }
  }
  self.postMessage({ type: 'done' });
};
