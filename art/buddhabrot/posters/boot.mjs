import { parentPort } from 'node:worker_threads';
globalThis.self = globalThis;
globalThis.postMessage = (m, t) => parentPort.postMessage(m, t || []);
parentPort.on('message', d => globalThis.onmessage && globalThis.onmessage({ data: d }));
await import('../js/worker.js');
