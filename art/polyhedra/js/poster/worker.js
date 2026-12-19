// Builds and realizes the shapes of a poster, one after another, off the main thread.
//   in:  { cells: [{ key, text, chain }], maxEdges }   chain: the URL's m (e.g. 'canonical')
//   out: { type: 'cell', key, mesh, symmetry, pos, id }  id: the fingerprint (fingerprint.js)
//        { type: 'error', key, message }
//        { type: 'done' }

import { describe } from '../graph/notation.js';
import { faceCensus } from '../graph/mesh.js';
import { Session } from '../realize/pipeline.js';
import { parseSteps, message } from '../realize/chain.js';
import { fitMatrices, pointGroup, views } from '../graph/symmetry.js';
import { fingerprint } from './fingerprint.js';

self.onmessage = e => {
  const { cells, maxEdges = 60000 } = e.data;
  for (const c of cells) {
    try {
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
