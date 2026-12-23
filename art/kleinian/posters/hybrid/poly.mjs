// Canonical polyhedra from the Conway polyhedra app (art/polyhedra/js), headless.
// usage: node poly.mjs tI aC ...  ->  JSON { name: { pos: [...], faces: [[...]] } }
const APP = '../../../polyhedra/js/';
const { build, Realization } = await import(APP + 'realize/pipeline.js');
const { flatten } = await import(APP + 'realize/canonical.js');
const out = {};
for (const name of process.argv.slice(2)) {
  const { P } = build(name);
  const R = new Realization(P, flatten(P), 'canonical');
  while (!R.done) R.step();
  out[name] = { pos: Array.from(P.pos), faces: P.faces.map(f => Array.from(f)), err: R.err, it: R.it };
}
console.log(JSON.stringify(out));
