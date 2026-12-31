import { PI, TAU, clamp, mulberry32 } from '../core/math.js';
import { ROAD_HALF, TRAIL_HALF, getRoadNormal, getRoadPropYaw, findNearestRoad } from './roads.js';
import { SEA_LEVEL, getBiomeWeights, sampleWorld, sampleHeight, sampleNormal } from './terrain.js';
import { LANDMARKS } from './landmarks.js';

export const CHUNK_SIZE = 72;
export const CHUNK_GRID_HIGH = 18; // 4m vertex spacing (LOD 0)
export const CHUNK_GRID_LOW = 6;   // 12m vertex spacing (LOD 1, exact 3:1 divisor of 18)
export const WATER_GRID = 8;

// 4-bit edge stitch mask for LOD 0 chunks bordering LOD 1 chunks
export const STITCH_NORTH = 1; // iz = 0   (-Z)
export const STITCH_SOUTH = 2; // iz = G   (+Z)
export const STITCH_WEST  = 4; // ix = 0   (-X)
export const STITCH_EAST  = 8; // ix = G   (+X)

export const PROP_TYPES = [
  'pine', 'broadleaf', 'rock', 'cottage',
  'windmill', 'post', 'rail', 'tuft', 'gate', 'ramp', 'cairn',
];
export const INSTANCE_STRIDE_FLOATS = 9; // x, y, z, s, yaw, sway, r, g, b

export function chunkKey(cx, cz) {
  return `${cx},${cz}`;
}

export function buildGridIndices(grid, stitchMask = 0) {
  const G = grid;
  const row = G + 1;
  const v = (ix, iz) => iz * row + ix;
  const out = [];

  const emitQuad = (ix, iz) => {
    const a = v(ix, iz);
    const b = a + 1;
    const c = a + row;
    const d = c + 1;
    out.push(a, c, b, b, c, d);
  };

  if (stitchMask === 0 || G !== CHUNK_GRID_HIGH) {
    for (let iz = 0; iz < G; iz++) {
      for (let ix = 0; ix < G; ix++) emitQuad(ix, iz);
    }
    return new Uint16Array(out);
  }

  const sN = (stitchMask & STITCH_NORTH) !== 0;
  const sS = (stitchMask & STITCH_SOUTH) !== 0;
  const sW = (stitchMask & STITCH_WEST) !== 0;
  const sE = (stitchMask & STITCH_EAST) !== 0;

  // Interior quads always untouched
  for (let iz = 1; iz < G - 1; iz++) {
    for (let ix = 1; ix < G - 1; ix++) emitQuad(ix, iz);
  }

  // Dedicated 1x1 corners when both adjacent edges are unstitched
  if (!sN && !sW) emitQuad(0, 0);
  if (!sN && !sE) emitQuad(G - 1, 0);
  if (!sS && !sW) emitQuad(0, G - 1);
  if (!sS && !sE) emitQuad(G - 1, G - 1);

  // North edge (iz = 0..1)
  if (sN) {
    for (let c0 = 0; c0 < G; c0 += 3) {
      const c3 = c0 + 3;
      const skipStart = c0 === 0 && sW;
      const skipEnd = c3 === G && sE;
      if (!skipStart) out.push(v(c0, 0), v(c0, 1), v(c0 + 1, 1));
      out.push(v(c0, 0), v(c0 + 1, 1), v(c0 + 2, 1));
      if (skipEnd) {
        out.push(v(c0, 0), v(c3 - 1, 1), v(c3, 0));
      } else {
        out.push(v(c0, 0), v(c0 + 2, 1), v(c3, 1));
        out.push(v(c0, 0), v(c3, 1), v(c3, 0));
      }
    }
  } else {
    for (let ix = 1; ix < G - 1; ix++) emitQuad(ix, 0);
  }

  // South edge (iz = G-1..G)
  if (sS) {
    for (let c0 = 0; c0 < G; c0 += 3) {
      const c3 = c0 + 3;
      const skipStart = c0 === 0 && sW;
      const skipEnd = c3 === G && sE;
      if (!skipStart) out.push(v(c0, G), v(c0 + 1, G - 1), v(c0, G - 1));
      out.push(v(c0, G), v(c0 + 2, G - 1), v(c0 + 1, G - 1));
      if (skipEnd) {
        out.push(v(c0, G), v(c3, G), v(c3 - 1, G - 1));
      } else {
        out.push(v(c0, G), v(c3, G - 1), v(c0 + 2, G - 1));
        out.push(v(c0, G), v(c3, G), v(c3, G - 1));
      }
    }
  } else {
    for (let ix = 1; ix < G - 1; ix++) emitQuad(ix, G - 1);
  }

  // West edge (ix = 0..1)
  if (sW) {
    for (let r0 = 0; r0 < G; r0 += 3) {
      const r3 = r0 + 3;
      const skipStart = r0 === 0 && sN;
      const skipEnd = r3 === G && sS;
      if (!skipStart) out.push(v(0, r0), v(1, r0 + 1), v(1, r0));
      out.push(v(0, r0), v(1, r0 + 2), v(1, r0 + 1));
      if (skipEnd) {
        out.push(v(0, r0), v(0, r3), v(1, r3 - 1));
      } else {
        out.push(v(0, r0), v(1, r3), v(1, r0 + 2));
        out.push(v(0, r0), v(0, r3), v(1, r3));
      }
    }
  } else {
    for (let iz = 1; iz < G - 1; iz++) emitQuad(0, iz);
  }

  // East edge (ix = G-1..G)
  if (sE) {
    for (let r0 = 0; r0 < G; r0 += 3) {
      const r3 = r0 + 3;
      const skipStart = r0 === 0 && sN;
      const skipEnd = r3 === G && sS;
      if (!skipStart) out.push(v(G, r0), v(G - 1, r0), v(G - 1, r0 + 1));
      out.push(v(G, r0), v(G - 1, r0 + 1), v(G - 1, r0 + 2));
      if (skipEnd) {
        out.push(v(G, r0), v(G - 1, r3 - 1), v(G, r3));
      } else {
        out.push(v(G, r0), v(G - 1, r0 + 2), v(G - 1, r3));
        out.push(v(G, r0), v(G - 1, r3), v(G, r3));
      }
    }
  } else {
    for (let iz = 1; iz < G - 1; iz++) emitQuad(G - 1, iz);
  }

  return new Uint16Array(out);
}

// Pack prop lists into flat interleaved Float32Arrays (9 floats per instance)
function packProps(props) {
  const packed = {};
  for (const k of PROP_TYPES) {
    const arr = props[k];
    if (!arr || !arr.length) continue;
    const f = new Float32Array(arr.length * INSTANCE_STRIDE_FLOATS);
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      const o = i * INSTANCE_STRIDE_FLOATS;
      f[o]     = it.x;
      f[o + 1] = it.y;
      f[o + 2] = it.z;
      f[o + 3] = it.s;
      f[o + 4] = it.yaw;
      f[o + 5] = it.sway;
      f[o + 6] = it.tint[0];
      f[o + 7] = it.tint[1];
      f[o + 8] = it.tint[2];
    }
    packed[k] = f;
  }
  return packed;
}

function isNearLandmark(px, pz, pad = 0) {
  for (const lm of LANDMARKS) {
    if (lm.id === 'valley') continue;
    const clearR = (lm.id === 'mill' ? 16 : 11) + pad;
    const dx = px - lm.x;
    const dz = pz - lm.z;
    if (dx * dx + dz * dz < clearR * clearR) return true;
  }
  return false;
}

/**
 * Pure deterministic chunk builder shared between the Web Worker,
 * main-thread synchronous fallback, and Node unit tests.
 * Returns typed arrays ready to be transferred zero-copy from a worker.
 */
export function generateChunkData(cx, cz, lod = 0, propDensity = 1.0) {
  const ox = cx * CHUNK_SIZE;
  const oz = cz * CHUNK_SIZE;
  const grid = lod === 0 ? CHUNK_GRID_HIGH : CHUNK_GRID_LOW;
  const step = CHUNK_SIZE / grid;
  const nVerts = (grid + 1) * (grid + 1);
  const pos = new Float32Array(nVerts * 3);
  const norm = new Float32Array(nVerts * 3);
  const data = new Float32Array(nVerts * 4);
  const roadCoord = new Float32Array(nVerts * 4);
  const tmpN = [0, 1, 0];

  let hasWater = false;
  let minY = Infinity;
  let maxY = -Infinity;

  let vi = 0;
  for (let iz = 0; iz <= grid; iz++) {
    const wz = oz + iz * step;
    for (let ix = 0; ix <= grid; ix++) {
      const wx = ox + ix * step;
      const s = sampleWorld(wx, wz);
      pos[vi * 3]     = wx;
      pos[vi * 3 + 1] = s.h;
      pos[vi * 3 + 2] = wz;
      sampleNormal(wx, wz, tmpN);
      norm[vi * 3]     = tmpN[0];
      norm[vi * 3 + 1] = tmpN[1];
      norm[vi * 3 + 2] = tmpN[2];
      const b = getBiomeWeights(wx, wz);
      data[vi * 4]     = s.dRoad;
      data[vi * 4 + 1] = s.dTrail;
      data[vi * 4 + 2] = s.rawH;
      data[vi * 4 + 3] = b.nTemp;
      roadCoord[vi * 4]     = s.rc.wx;
      roadCoord[vi * 4 + 1] = s.rc.wz;
      roadCoord[vi * 4 + 2] = s.rc.twx;
      roadCoord[vi * 4 + 3] = s.rc.twz;
      if (s.rawH < SEA_LEVEL + 0.5) hasWater = true;
      if (s.h < minY) minY = s.h;
      if (s.h > maxY) maxY = s.h;
      vi++;
    }
  }

  let waterPos = null;
  if (hasWater) {
    const wg = WATER_GRID;
    const wStep = CHUNK_SIZE / wg;
    waterPos = new Float32Array((wg + 1) * (wg + 1) * 3);
    let wi = 0;
    for (let z = 0; z <= wg; z++) {
      for (let x = 0; x <= wg; x++) {
        waterPos[wi * 3]     = ox + x * wStep;
        waterPos[wi * 3 + 1] = SEA_LEVEL;
        waterPos[wi * 3 + 2] = oz + z * wStep;
        wi++;
      }
    }
  }

  // Deterministic props, colliders, gates & jump ramps
  // Always keep identical RNG sequence for base density so High matches Step 2 exactly!
  const rng = mulberry32(((cx * 73856093) ^ (cz * 19349663) ^ 0x9e3779b9) >>> 0);
  const props = {
    pine: [], broadleaf: [], rock: [], cottage: [],
    windmill: [], post: [], rail: [], tuft: [], gate: [], ramp: [], cairn: [],
  };
  const colliders = [];
  const gates = [];
  const ramps = [];
  const windmills = [];

  const keepPropFactor = clamp(propDensity, 0.25, 1.0) * (lod === 0 ? 1.0 : 0.72);
  const density = 32;
  for (let i = 0; i < density; i++) {
    const px = ox + rng() * CHUNK_SIZE;
    const pz = oz + rng() * CHUNK_SIZE;
    const s = sampleWorld(px, pz);
    if (s.rawH < SEA_LEVEL + 0.9) continue;
    if (s.dRoad < ROAD_HALF + 3.2 || s.dTrail < TRAIL_HALF + 2.2) continue;
    if (isNearLandmark(px, pz)) continue;
    const b = getBiomeWeights(px, pz);
    const roll = rng();

    // Preserve deterministic RNG consumption while thinning props for lower density / LOD 1
    const keepRoll = (keepPropFactor >= 0.999) ? 0 : (i / density);

    if (s.h > 55) {
      if (roll < 0.25) {
        const sc = 1.0 + rng() * 1.9;
        const yaw = rng() * TAU;
        if (keepRoll < keepPropFactor) {
          props.rock.push({ x: px, y: s.h - 0.15, z: pz, s: sc, yaw, sway: 0, tint: [0.95, 0.98, 1.02] });
        }
        colliders.push({ x: px, z: pz, r: 0.95 * sc });
      }
      continue;
    }

    if (roll < 0.42 && s.h > 2.2) {
      const pineChance = clamp(0.28 + b.alpineBias * 0.8 + (s.h - 14) * 0.025, 0.18, 0.92);
      if (rng() < pineChance) {
        const sc = 0.82 + rng() * 1.05;
        const t = 0.85 + rng() * 0.3;
        const yaw = rng() * TAU;
        if (keepRoll < keepPropFactor) {
          props.pine.push({ x: px, y: s.h, z: pz, s: sc, yaw, sway: 0.045, tint: [t * 0.92, t * 1.02, t * 0.92] });
        }
        colliders.push({ x: px, z: pz, r: 0.55 * sc });
      } else {
        const sc = 0.8 + rng() * 0.85;
        let tint;
        if (b.nTemp > 0.22 && rng() < 0.72) {
          tint = rng() < 0.5 ? [1.75, 1.05, 0.45] : [1.65, 0.62, 0.42];
        } else {
          const g = 0.86 + rng() * 0.28;
          tint = [g, g * 1.04, g * 0.88];
        }
        const yaw = rng() * TAU;
        if (keepRoll < keepPropFactor) {
          props.broadleaf.push({ x: px, y: s.h, z: pz, s: sc, yaw, sway: 0.075, tint });
        }
        colliders.push({ x: px, z: pz, r: 0.6 * sc });
      }
    } else if (roll < 0.52) {
      const sc = 0.75 + rng() * 1.45;
      const g = 0.88 + rng() * 0.24;
      const yaw = rng() * TAU;
      if (keepRoll < keepPropFactor) {
        props.rock.push({ x: px, y: s.h - 0.1, z: pz, s: sc, yaw, sway: 0, tint: [g, g, g * 0.98] });
      }
      colliders.push({ x: px, z: pz, r: 0.9 * sc });
    } else if (roll < 0.94 && s.h > 2.2 && s.h < 42) {
      const sc = 0.75 + rng() * 0.65;
      const tint = rng() < 0.35 ? [1.12, 1.06, 0.92] : [0.95, 1.04, 0.9];
      const yaw = rng() * TAU;
      if (lod === 0 && keepRoll < keepPropFactor) {
        props.tuft.push({ x: px, y: s.h, z: pz, s: sc, yaw, sway: 0.12, tint });
      }
    }
  }

  // Occasional scenic cottages near paved roads
  if (rng() < 0.32 && (Math.abs(cx) > 0 || Math.abs(cz) > 0)) {
    for (let tries = 0; tries < 6; tries++) {
      const px = ox + 10 + rng() * (CHUNK_SIZE - 20);
      const pz = oz + 10 + rng() * (CHUNK_SIZE - 20);
      const s = sampleWorld(px, pz);
      if (s.rawH > 4.5 && s.h < 34 && s.dRoad > 13.5 && s.dRoad < 34 && !isNearLandmark(px, pz, 5)) {
        const yaw = rng() * TAU;
        props.cottage.push({ x: px, y: s.h - 0.15, z: pz, s: 1.0, yaw, sway: 0, tint: [1, 1, 1] });
        colliders.push({ x: px, z: pz, r: 3.4 });
        break;
      }
    }
  }

  // Road guideposts & wooden bridge side railings along road corridors
  const stepP = 9.0;
  for (let lz = 0; lz < CHUNK_SIZE; lz += stepP) {
    for (let lx = 0; lx < CHUNK_SIZE; lx += stepP) {
      const px = ox + lx + stepP * 0.5;
      const pz = oz + lz + stepP * 0.5;
      const s = sampleWorld(px, pz);
      if (s.dRoad > 2.5 && s.dRoad < 6.4) {
        const n = getRoadNormal(px, pz);
        const rx = px + n.x * (4.9 - s.dRoad);
        const rz = pz + n.z * (4.9 - s.dRoad);
        const rs = sampleWorld(rx, rz);
        const yaw = getRoadPropYaw(rx, rz);
        if (rs.rawH < SEA_LEVEL + 0.5) {
          props.rail.push({ x: rx, y: rs.h, z: rz, s: 1.0, yaw, sway: 0, tint: [1, 1, 1] });
        } else if (rng() < 0.24) {
          props.post.push({ x: rx, y: rs.h, z: rz, s: 1.0, yaw: Math.atan2(n.x, -n.z), sway: 0, tint: [1, 1, 1] });
        }
      }
    }
  }

  // Hand-placed iconic landmarks inside their chunk
  for (const lm of LANDMARKS) {
    if (lm.x >= ox && lm.x < ox + CHUNK_SIZE && lm.z >= oz && lm.z < oz + CHUNK_SIZE) {
      if (lm.id === 'mill') {
        const y = sampleHeight(lm.x, lm.z);
        props.windmill.push({ x: lm.x, y: y - 0.1, z: lm.z, s: 1.15, yaw: 0.55, sway: 0, tint: [1, 1, 1] });
        windmills.push({ x: lm.x, y: y + 9.2 * 1.15, z: lm.z, yaw: 0.55, s: 1.15 });
        colliders.push({ x: lm.x, z: lm.z, r: 2.8 });
      } else if (lm.id !== 'valley') {
        const y = sampleHeight(lm.x, lm.z);
        props.cairn.push({ x: lm.x, y, z: lm.z, s: 1.0, yaw: 0.4, sway: 0, tint: [1, 1, 1] });
      }
    }
  }

  const tryAddGate = (gx, gz) => {
    if (gx < ox || gx >= ox + CHUNK_SIZE || gz < oz || gz >= oz + CHUNK_SIZE) return;
    const road = findNearestRoad(gx, gz);
    const yaw = getRoadPropYaw(road.x, road.z);
    const y = sampleHeight(road.x, road.z);
    props.gate.push({ x: road.x, y, z: road.z, s: 1.05, yaw, sway: 0, tint: [1, 1, 1] });
    gates.push({ x: road.x, y, z: road.z, yaw, passed: false, id: `${cx},${cz},${Math.round(road.x)}` });
  };
  const tryAddRamp = (rx, rz) => {
    const road = findNearestRoad(rx, rz);
    if (road.x < ox || road.x >= ox + CHUNK_SIZE || road.z < oz || road.z >= oz + CHUNK_SIZE) return;
    const s = sampleWorld(road.x, road.z);
    if (s.rawH < SEA_LEVEL + 1.5) return;
    let yaw = getRoadPropYaw(road.x, road.z);
    const upZ = -Math.cos(yaw);
    if (upZ > 0) yaw += PI;
    props.ramp.push({ x: road.x, y: s.h - 0.08, z: road.z, s: 1.0, yaw, sway: 0, tint: [1, 1, 1] });
    ramps.push({ x: road.x, y: s.h - 0.08, z: road.z, yaw });
  };

  if (cx === 0 && cz === -1) tryAddGate(0, -48);
  if (cx === -1 && cz === -2) tryAddRamp(0.5, -108);
  if (rng() < 0.2 && !(cx === 0 && cz === 0)) {
    const gx = ox + CHUNK_SIZE * 0.5;
    const gz = oz + CHUNK_SIZE * 0.5;
    if (sampleWorld(gx, gz).dRoad < 24) tryAddGate(gx, gz);
  }
  if (rng() < 0.14 && !(cx === 0 && cz === 0)) {
    const rx = ox + 20 + rng() * (CHUNK_SIZE - 40);
    const rz = oz + 20 + rng() * (CHUNK_SIZE - 40);
    if (sampleWorld(rx, rz).dRoad < 24) tryAddRamp(rx, rz);
  }

  return {
    cx, cz, ox, oz, lod, grid, propDensity,
    minY, maxY,
    pos, norm, data, roadCoord,
    waterPos,
    propArrays: packProps(props),
    colliders, gates, ramps, windmills,
  };
}

export function collectChunkTransferables(chunkData) {
  const transfers = [
    chunkData.pos.buffer,
    chunkData.norm.buffer,
    chunkData.data.buffer,
    chunkData.roadCoord.buffer,
  ];
  if (chunkData.waterPos) transfers.push(chunkData.waterPos.buffer);
  for (const k of Object.keys(chunkData.propArrays)) {
    transfers.push(chunkData.propArrays[k].buffer);
  }
  return transfers;
}
