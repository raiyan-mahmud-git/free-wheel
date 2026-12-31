import {
  CHUNK_SIZE,
  CHUNK_GRID_HIGH,
  CHUNK_GRID_LOW,
  WATER_GRID,
  STITCH_NORTH,
  STITCH_SOUTH,
  STITCH_WEST,
  STITCH_EAST,
  PROP_TYPES,
  INSTANCE_STRIDE_FLOATS,
  chunkKey,
  buildGridIndices,
  generateChunkData,
} from './chunkData.js';
import { isWorkerAvailable, requestChunk } from './workerClient.js';

export { CHUNK_SIZE, CHUNK_GRID_HIGH, CHUNK_GRID_LOW, PROP_TYPES, chunkKey };
export const CHUNK_GRID = CHUNK_GRID_HIGH;
export const CHUNK_RADIUS = 5; // default (High preset)
export const chunks = new Map();

const inFlight = new Set();
const STRIDE_BYTES = INSTANCE_STRIDE_FLOATS * 4;

// Shared static GPU index buffers (16 stitch variants for LOD 0, 1 for LOD 1, 1 for water)
let sharedTerrain = null;
let sharedPropMeshes = null;
let activeStreamConfig = {
  viewRadius: CHUNK_RADIUS,
  lodNearDist: 3.5,
  propDensity: 1.0,
};
let lastX = 0;
let lastZ = -16;

export function initChunkResources(gl, propMeshes) {
  sharedPropMeshes = propMeshes;
  if (sharedTerrain) return sharedTerrain;

  const highIBs = new Array(16);
  const highCounts = new Uint32Array(16);
  for (let mask = 0; mask < 16; mask++) {
    const idx = buildGridIndices(CHUNK_GRID_HIGH, mask);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    highIBs[mask] = ib;
    highCounts[mask] = idx.length;
  }

  const lowIdx = buildGridIndices(CHUNK_GRID_LOW, 0);
  const lowIB = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lowIB);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, lowIdx, gl.STATIC_DRAW);

  const wIdx = buildGridIndices(WATER_GRID, 0);
  const waterIB = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, waterIB);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wIdx, gl.STATIC_DRAW);

  sharedTerrain = { highIBs, highCounts, lowIB, lowCount: lowIdx.length, waterIB, waterCount: wIdx.length };
  return sharedTerrain;
}

export function getSharedTerrainIBs() {
  return sharedTerrain;
}

function createStaticPropVAO(gl, proto, flatArray) {
  const count = flatArray.length / INSTANCE_STRIDE_FLOATS;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  gl.bindBuffer(gl.ARRAY_BUFFER, proto.bufs.posBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, proto.bufs.normBuf);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, proto.bufs.colBuf);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);

  const instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, flatArray, gl.STATIC_DRAW);

  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, STRIDE_BYTES, 0);
  gl.vertexAttribDivisor(3, 1);

  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 2, gl.FLOAT, false, STRIDE_BYTES, 16);
  gl.vertexAttribDivisor(4, 1);

  gl.enableVertexAttribArray(5);
  gl.vertexAttribPointer(5, 3, gl.FLOAT, false, STRIDE_BYTES, 24);
  gl.vertexAttribDivisor(5, 1);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, proto.bufs.ib);
  gl.bindVertexArray(null);
  return { vao, buf: instBuf, count, indexCount: proto.count };
}

export function uploadChunkData(gl, d, propMeshes = sharedPropMeshes) {
  if (!sharedTerrain) initChunkResources(gl, propMeshes);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const bPos = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bPos);
  gl.bufferData(gl.ARRAY_BUFFER, d.pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  const bNorm = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bNorm);
  gl.bufferData(gl.ARRAY_BUFFER, d.norm, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  const bData = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bData);
  gl.bufferData(gl.ARRAY_BUFFER, d.data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);

  const bRoad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bRoad);
  gl.bufferData(gl.ARRAY_BUFFER, d.roadCoord, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);

  const initIB = d.lod === 0 ? sharedTerrain.highIBs[0] : sharedTerrain.lowIB;
  const initCount = d.lod === 0 ? sharedTerrain.highCounts[0] : sharedTerrain.lowCount;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, initIB);
  gl.bindVertexArray(null);

  let waterVAO = null;
  let waterBuf = null;
  let waterCount = 0;
  if (d.waterPos) {
    waterVAO = gl.createVertexArray();
    gl.bindVertexArray(waterVAO);
    waterBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, waterBuf);
    gl.bufferData(gl.ARRAY_BUFFER, d.waterPos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sharedTerrain.waterIB);
    gl.bindVertexArray(null);
    waterCount = sharedTerrain.waterCount;
  }

  // Upload static per-chunk prop instance VAOs once on chunk load!
  const propVAOs = {};
  if (propMeshes) {
    for (const k of PROP_TYPES) {
      const arr = d.propArrays[k];
      if (!arr || !arr.length) continue;
      const proto = propMeshes[k];
      if (!proto) continue;
      propVAOs[k] = createStaticPropVAO(gl, proto, arr);
    }
  }

  return {
    cx: d.cx,
    cz: d.cz,
    ox: d.ox,
    oz: d.oz,
    lod: d.lod,
    propDensity: d.propDensity,
    boundMask: 0,
    minY: d.minY,
    maxY: d.maxY,
    vao,
    bufs: [bPos, bNorm, bData, bRoad],
    count: initCount,
    waterVAO,
    waterBuf,
    waterCount,
    propVAOs,
    colliders: d.colliders,
    gates: d.gates,
    ramps: d.ramps,
    windmills: d.windmills,
  };
}

export function buildChunk(gl, cx, cz, lod = 0, propDensity = activeStreamConfig.propDensity) {
  return uploadChunkData(gl, generateChunkData(cx, cz, lod, propDensity));
}

export function disposeChunk(gl, c) {
  gl.deleteVertexArray(c.vao);
  for (const b of c.bufs) gl.deleteBuffer(b);
  if (c.waterVAO) {
    gl.deleteVertexArray(c.waterVAO);
    gl.deleteBuffer(c.waterBuf);
  }
  if (c.propVAOs) {
    for (const k of Object.keys(c.propVAOs)) {
      const p = c.propVAOs[k];
      gl.deleteVertexArray(p.vao);
      gl.deleteBuffer(p.buf);
    }
  }
}

export function setChunkStreamConfig(cfg) {
  activeStreamConfig = { ...activeStreamConfig, ...cfg };
}

export function getDesiredLod(dx, dz, lodNearDist = activeStreamConfig.lodNearDist) {
  return (dx * dx + dz * dz <= lodNearDist * lodNearDist) ? 0 : 1;
}

export function computeChunkStitchMask(ch) {
  if (ch.lod !== 0) return 0;
  let mask = 0;
  const n = chunks.get(chunkKey(ch.cx, ch.cz - 1));
  const s = chunks.get(chunkKey(ch.cx, ch.cz + 1));
  const w = chunks.get(chunkKey(ch.cx - 1, ch.cz));
  const e = chunks.get(chunkKey(ch.cx + 1, ch.cz));
  if (n && n.lod > 0) mask |= STITCH_NORTH;
  if (s && s.lod > 0) mask |= STITCH_SOUTH;
  if (w && w.lod > 0) mask |= STITCH_WEST;
  if (e && e.lod > 0) mask |= STITCH_EAST;
  return mask;
}

export function ensureImmediateChunks(gl, x, z, radius = 2) {
  const pcx = Math.floor(x / CHUNK_SIZE);
  const pcz = Math.floor(z / CHUNK_SIZE);
  lastX = x;
  lastZ = z;
  for (let dz = -radius; dz <= radius; dz++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const cx = pcx + dx;
      const cz = pcz + dz;
      const k = chunkKey(cx, cz);
      const lod = getDesiredLod(dx, dz);
      const existing = chunks.get(k);
      if (!existing) {
        chunks.set(k, buildChunk(gl, cx, cz, lod, activeStreamConfig.propDensity));
      } else if (existing.lod > lod) {
        disposeChunk(gl, existing);
        chunks.set(k, buildChunk(gl, cx, cz, lod, activeStreamConfig.propDensity));
      }
    }
  }
}

const MAX_IN_FLIGHT = 6;
const _missing = [];

export function updateChunkStreaming(gl, x, z) {
  const pcx = Math.floor(x / CHUNK_SIZE);
  const pcz = Math.floor(z / CHUNK_SIZE);
  const viewRadius = activeStreamConfig.viewRadius;
  const maxR2 = (viewRadius + 0.5) * (viewRadius + 0.5);
  const propDensity = activeStreamConfig.propDensity;
  lastX = x;
  lastZ = z;

  _missing.length = 0;
  for (let dz = -viewRadius; dz <= viewRadius; dz++) {
    for (let dx = -viewRadius; dx <= viewRadius; dx++) {
      const d2 = dx * dx + dz * dz;
      if (d2 > maxR2) continue;
      const cx = pcx + dx;
      const cz = pcz + dz;
      const k = chunkKey(cx, cz);
      const lod = getDesiredLod(dx, dz);
      const reqKey = `${k}:${lod}:${propDensity}`;
      if (inFlight.has(reqKey)) continue;
      const existing = chunks.get(k);
      if (!existing || existing.lod !== lod || existing.propDensity !== propDensity) {
        _missing.push({ cx, cz, k, reqKey, lod, d2 });
      }
    }
  }

  _missing.sort((a, b) => a.d2 - b.d2);

  if (isWorkerAvailable()) {
    const budget = Math.max(0, MAX_IN_FLIGHT - inFlight.size);
    for (let i = 0; i < Math.min(budget, _missing.length); i++) {
      const m = _missing[i];
      inFlight.add(m.reqKey);
      requestChunk(m.cx, m.cz, m.lod, propDensity)
        .then(msg => {
          inFlight.delete(m.reqKey);
          const curPcx = Math.floor(lastX / CHUNK_SIZE);
          const curPcz = Math.floor(lastZ / CHUNK_SIZE);
          const ndx = m.cx - curPcx;
          const ndz = m.cz - curPcz;
          const evictR2 = (activeStreamConfig.viewRadius + 2) * (activeStreamConfig.viewRadius + 2);
          if (ndx * ndx + ndz * ndz > evictR2) return;
          if (msg.data.propDensity !== activeStreamConfig.propDensity) return;

          const prev = chunks.get(m.k);
          if (prev) disposeChunk(gl, prev);
          chunks.set(m.k, uploadChunkData(gl, msg.data));
        })
        .catch(() => {
          inFlight.delete(m.reqKey);
        });
    }
  } else if (_missing.length) {
    const m = _missing[0];
    const prev = chunks.get(m.k);
    if (prev) disposeChunk(gl, prev);
    chunks.set(m.k, buildChunk(gl, m.cx, m.cz, m.lod, propDensity));
  }

  // Evict distant chunks cleanly
  const maxD2 = (viewRadius + 2) * (viewRadius + 2);
  for (const [k, c] of chunks) {
    const dx = c.cx - pcx;
    const dz = c.cz - pcz;
    if (dx * dx + dz * dz > maxD2) {
      disposeChunk(gl, c);
      chunks.delete(k);
    }
  }
}
