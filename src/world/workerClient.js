// Shared ES module Web Worker client for chunks, world map, and minimap tiles.
// Uses the exact same pure builders as main-thread fallback and Node tests.

let worker = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map();

function ensureWorker() {
  if (worker || workerFailed) return worker;
  if (typeof Worker === 'undefined') {
    workerFailed = true;
    return null;
  }
  try {
    worker = new Worker(new URL('../workers/worldWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => {
      const msg = e.data;
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      entry.resolve(msg);
    };
    worker.onerror = err => {
      console.error('World worker error:', err);
      workerFailed = true;
      for (const entry of pending.values()) entry.reject(err);
      pending.clear();
      worker = null;
    };
  } catch (err) {
    console.warn('Web Worker unavailable, falling back to main thread:', err);
    workerFailed = true;
    worker = null;
  }
  return worker;
}

export function isWorkerAvailable() {
  return ensureWorker() !== null;
}

export function requestChunk(cx, cz, lod, propDensity) {
  const w = ensureWorker();
  if (!w) return Promise.reject(new Error('Worker unavailable'));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ type: 'chunk', id, cx, cz, lod, propDensity });
  });
}

export function requestWorldMap(centerX, centerZ, range, res) {
  const w = ensureWorker();
  if (!w) return Promise.reject(new Error('Worker unavailable'));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ type: 'worldmap', id, centerX, centerZ, range, res });
  });
}

export function requestMinimapTile(tx, tz, res, worldSize) {
  const w = ensureWorker();
  if (!w) return Promise.reject(new Error('Worker unavailable'));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ type: 'minimapTile', id, tx, tz, res, worldSize });
  });
}
