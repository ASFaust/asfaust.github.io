// The Shape panel (unchanged in design): the favourites, the notation, the operator buttons, the
// seed, the named shapes, and the Random button's strings.

import { parse, estimate } from '../graph/notation.js';
import { OPS } from '../graph/operators.js';
import { seed, JOHNSON_NAMES, MAX_N } from '../graph/seeds.js';
import { NUM } from '../realize/chain.js';
import { st } from './state.js';
import { run, hooks } from './realize.js';

const $ = id => document.getElementById(id);


const SEEDS = [
  ['Platonic', [['T', 'Tetrahedron'], ['C', 'Cube'], ['O', 'Octahedron'], ['D', 'Dodecahedron'], ['I', 'Icosahedron']]],
  ['Families', [['P', 'Prism'], ['A', 'Antiprism'], ['Y', 'Pyramid'], ['U', 'Cupola']]],
  ['Johnson solids', Object.entries(JOHNSON_NAMES).map(([k, name]) => ['J' + k, `J${k} ${name}`])],
];
export const FAMILY = 'PAYU';

const NAMED = [
  ['Archimedean', [['tT', 'truncated tetrahedron'], ['aC', 'cuboctahedron'], ['tC', 'truncated cube'], ['tO', 'truncated octahedron'],
    ['eC', 'rhombicuboctahedron'], ['bC', 'truncated cuboctahedron'], ['sC', 'snub cube'], ['aD', 'icosidodecahedron'],
    ['tD', 'truncated dodecahedron'], ['tI', 'truncated icosahedron'], ['eD', 'rhombicosidodecahedron'],
    ['bD', 'truncated icosidodecahedron'], ['sD', 'snub dodecahedron']]],
  ['Catalan', [['kT', 'triakis tetrahedron'], ['jC', 'rhombic dodecahedron'], ['kO', 'triakis octahedron'], ['kC', 'tetrakis hexahedron'],
    ['oC', 'deltoidal icositetrahedron'], ['mC', 'disdyakis dodecahedron'], ['gC', 'pentagonal icositetrahedron'],
    ['jD', 'rhombic triacontahedron'], ['kD', 'pentakis dodecahedron'], ['kI', 'triakis icosahedron'],
    ['oD', 'deltoidal hexecontahedron'], ['mD', 'disdyakis triacontahedron'], ['gD', 'pentagonal hexecontahedron']]],
  ['More', [['dP5', 'pentagonal bipyramid'], ['dA5', 'pentagonal trapezohedron'], ['cD', 'Goldberg polyhedron GP(2,0)'],
    ['tkD', 'Goldberg polyhedron GP(3,0)'], ['dcD', 'geodesic sphere (2,0)'], ['pD', 'propello-dodecahedron'],
    ['cC', 'chamfered cube'], ['gpD', 'gyro-propello-dodecahedron']]],
];

export function buildPickers() {
  const sel = $('p-seed');
  for (const [group, items] of SEEDS) {
    const g = document.createElement('optgroup');
    g.label = group;
    for (const [v, label] of items) g.append(new Option(label, v));
    sel.append(g);
  }
  $('p-n').max = MAX_N;
  const named = $('p-named');
  named.append(new Option('—', ''));
  for (const [group, items] of NAMED) {
    const g = document.createElement('optgroup');
    g.label = group;
    for (const [v, label] of items) g.append(new Option(`${label} (${v})`, v));
    named.append(g);
  }
  const ops = $('ops');
  for (const [k, def] of Object.entries(OPS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = `<b>${k}</b><span>${def.name}</span>`;
    b.title = def.base ? `${def.name} = ${def.base}` : def.name;
    b.addEventListener('click', () => setText(k + st.text));
    ops.append(b);
  }
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.className = 'undo';
  undo.innerHTML = '<b>⌫</b><span>undo</span>';
  undo.title = 'Remove the last operator applied (the leftmost)';
  undo.addEventListener('click', () => {
    const t = st.text.replace(/^[a-z]\d*/, '');
    if (t !== st.text && t) setText(t);
  });
  ops.append(undo);
}

// shows the seed and named shape that match the parsed string
function syncPickers(p) {
  const v = p.letter === 'J' ? 'J' + p.n : p.letter;
  $('p-seed').value = v;
  const fam = FAMILY.includes(p.letter);
  $('n-param').classList.toggle('hidden', !fam);
  if (fam) $('p-n').value = p.n;
  $('p-named').value = [...$('p-named').options].some(o => o.value === p.text) ? p.text : '';
  $('p-notation').value = p.text;
}

export const opsPart = () => st.text.replace(/([TCODI]|[PAYUJ]\d*)$/, '');

// A new polyhedron starts as built: the chain belongs to the old one.
export function setText(t) {
  st.text = t.replace(/\s+/g, '');
  st.steps = [];
  $('p-notation').value = st.text;
  run();
}

// ---------- random ----------

const RANDOM_SEEDS = ['T', 'C', 'O', 'D', 'I', 'D', 'I', 'P5', 'P6', 'A4', 'A5', 'A7', 'Y5', 'U5', 'J17', 'J29', 'J37', 'J45', 'J46'];
const RANDOM_OPS = 'atkjgpceobmnzsd';
export function randomText() {
  for (;;) {
    const s = RANDOM_SEEDS[Math.floor(Math.random() * RANDOM_SEEDS.length)];
    let t = s;
    const k = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < k; i++) {
      let o = RANDOM_OPS[Math.floor(Math.random() * RANDOM_OPS.length)];
      // d twice in a row does nothing
      if (o === 'd' && t[0] === 'd') o = 'k';
      t = o + t;
    }
    const p = parse(t);
    const P = seed(p.letter, p.n);
    const [, e] = estimate([P.nv, P.ne, P.nf], p.ops);
    if (e >= 60 && e <= 8000) return t;
  }
}

hooks.parsed = syncPickers;
