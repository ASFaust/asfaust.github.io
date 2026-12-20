// A canonical code of a polyhedron's face graph (its map on the sphere), so that two strings that
// give the same polyhedron are found to be the same (posters C4–C6: td = dk, da = j, ad = a …).
// From each half-edge, in each orientation, the half-edges are numbered in the order a walk
// (next round the face, twin across the edge) first meets them; the code is the list of
// (next, twin) numbers. The smallest code over every start is the same for isomorphic maps, mirror
// images included (walking prev instead of next is the mirror). O(half-edges²), fine for posters.

import { topology } from '../graph/mesh.js';

export function fingerprint(P) {
  const T = topology(P), nh = T.nh;
  let best = null;
  const num = new Int32Array(nh), order = new Int32Array(nh), code = new Int32Array(2 * nh);
  for (const step of [T.next, T.prev]) {
    for (let h0 = 0; h0 < nh; h0++) {
      num.fill(-1);
      let seen = 0, head = 0, worse = false, better = best === null;
      num[h0] = seen; order[seen++] = h0;
      while (head < seen) {
        const h = order[head];
        for (const g of [step[h], T.twin[h]]) if (num[g] < 0) { num[g] = seen; order[seen++] = g; }
        const k = 2 * head;
        code[k] = num[step[h]]; code[k + 1] = num[T.twin[h]];
        // stop as soon as this start is known to give a larger code
        if (!better) for (const i of [k, k + 1]) {
          if (code[i] < best[i]) { better = true; break; }
          if (code[i] > best[i]) { worse = true; break; }
        }
        if (worse) break;
        head++;
      }
      if (!worse && better) best = code.slice();
    }
  }
  return `${P.nv}/${P.nf}/${best.join(',')}`;
}
