const { cuspByPath } = await import('../js/cusps.js');
const out = {};
for (const f of process.argv.slice(2)) { const [p, q] = f.split('/').map(Number); out[f] = cuspByPath(p, q); }
console.log(JSON.stringify(out));
