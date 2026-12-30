import { PI, TAU, clamp, mulberry32 } from '../core/math.js';
import { ROAD_HALF, TRAIL_HALF, getRoadCoords, getRoadNormal, getRoadPropYaw, findNearestRoad } from './roads.js';
import { SEA_LEVEL, getBiomeWeights, sampleWorld, sampleHeight, sampleNormal } from './terrain.js';
import { LANDMARKS } from './landmarks.js';

export const CHUNK_SIZE = 72;
export const CHUNK_GRID = 18; // 4m vertex spacing, super crisp sculpted roads
export const CHUNK_RADIUS = 5; // 11x11 chunks ~ 800m diameter vista!
export const chunks = new Map();

export function chunkKey(cx, cz) { return `${cx},${cz}`; }

export function buildChunk(gl, cx, cz) {
  const ox = cx * CHUNK_SIZE;
  const oz = cz * CHUNK_SIZE;
  const step = CHUNK_SIZE / CHUNK_GRID;
  const nVerts = (CHUNK_GRID + 1) * (CHUNK_GRID + 1);
  const pos = new Float32Array(nVerts * 3);
  const norm = new Float32Array(nVerts * 3);
  const data = new Float32Array(nVerts * 4);
  const roadCoord = new Float32Array(nVerts * 4);
  const tmpN = [0, 1, 0];

  let hasWater = false;
  let minY = Infinity, maxY = -Infinity;

  let vi = 0;
  for (let iz = 0; iz <= CHUNK_GRID; iz++) {
    const wz = oz + iz * step;
    for (let ix = 0; ix <= CHUNK_GRID; ix++) {
      const wx = ox + ix * step;
      const s = sampleWorld(wx, wz);
      pos[vi*3]   = wx;
      pos[vi*3+1] = s.h;
      pos[vi*3+2] = wz;
      sampleNormal(wx, wz, tmpN);
      norm[vi*3]   = tmpN[0];
      norm[vi*3+1] = tmpN[1];
      norm[vi*3+2] = tmpN[2];
      const b = getBiomeWeights(wx, wz);
      data[vi*4]   = s.dRoad;
      data[vi*4+1] = s.dTrail;
      data[vi*4+2] = s.rawH;
      data[vi*4+3] = b.nTemp;
      // Smooth unwrapped warped coordinates for exact per-pixel road/trail distance in fragment shader
      roadCoord[vi*4]   = s.rc.wx;
      roadCoord[vi*4+1] = s.rc.wz;
      roadCoord[vi*4+2] = s.rc.twx;
      roadCoord[vi*4+3] = s.rc.twz;
      if (s.rawH < SEA_LEVEL + 0.5) hasWater = true;
      if (s.h < minY) minY = s.h;
      if (s.h > maxY) maxY = s.h;
      vi++;
    }
  }

  const idx = new Uint16Array(CHUNK_GRID * CHUNK_GRID * 6);
  let ii = 0;
  for (let iz = 0; iz < CHUNK_GRID; iz++) {
    for (let ix = 0; ix < CHUNK_GRID; ix++) {
      const a = iz * (CHUNK_GRID + 1) + ix;
      const b = a + 1;
      const c = a + CHUNK_GRID + 1;
      const d = c + 1;
      idx[ii++] = a; idx[ii++] = c; idx[ii++] = b;
      idx[ii++] = b; idx[ii++] = c; idx[ii++] = d;
    }
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const bPos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bPos); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const bNorm = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bNorm); gl.bufferData(gl.ARRAY_BUFFER, norm, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  const bData = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bData); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
  const bRoad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bRoad); gl.bufferData(gl.ARRAY_BUFFER, roadCoord, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
  const bIdx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  // Water plane for this chunk if any vertex lies near/below sea level
  let waterVAO = null, waterBufs = null, waterCount = 0;
  if (hasWater) {
    const wg = 8;
    const wStep = CHUNK_SIZE / wg;
    const wPos = new Float32Array((wg+1)*(wg+1)*3);
    const wIdx = new Uint16Array(wg*wg*6);
    let wi = 0;
    for (let z = 0; z <= wg; z++) {
      for (let x = 0; x <= wg; x++) {
        wPos[wi*3] = ox + x*wStep;
        wPos[wi*3+1] = SEA_LEVEL;
        wPos[wi*3+2] = oz + z*wStep;
        wi++;
      }
    }
    let wii = 0;
    for (let z = 0; z < wg; z++) {
      for (let x = 0; x < wg; x++) {
        const a = z*(wg+1)+x, b = a+1, c = a+wg+1, d = c+1;
        wIdx[wii++] = a; wIdx[wii++] = c; wIdx[wii++] = b;
        wIdx[wii++] = b; wIdx[wii++] = c; wIdx[wii++] = d;
      }
    }
    waterVAO = gl.createVertexArray();
    gl.bindVertexArray(waterVAO);
    const wb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, wb); gl.bufferData(gl.ARRAY_BUFFER, wPos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const wib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wIdx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    waterBufs = [wb, wib];
    waterCount = wIdx.length;
  }

  // Deterministic props, colliders, gates & jump ramps
  const rng = mulberry32(((cx * 73856093) ^ (cz * 19349663) ^ 0x9e3779b9) >>> 0);
  const props = {
    pine: [], broadleaf: [], rock: [], cottage: [],
    windmill: [], post: [], rail: [], tuft: [], gate: [], ramp: [], cairn: []
  };
  const colliders = [];
  const gates = [];
  const ramps = [];
  const windmills = [];

  // Helper: keep a clear radius around every landmark so trees/rocks/cottages never hide them
  const isNearLandmark = (px, pz, pad = 0) => {
    for (const lm of LANDMARKS) {
      if (lm.id === 'valley') continue;
      const clearR = (lm.id === 'mill' ? 16 : 11) + pad;
      const dx = px - lm.x, dz = pz - lm.z;
      if (dx * dx + dz * dz < clearR * clearR) return true;
    }
    return false;
  };

  // Scatter trees, rocks & flowers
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

    if (s.h > 55) {
      if (roll < 0.25) {
        const sc = 1.0 + rng() * 1.9;
        props.rock.push({ x:px, y:s.h - 0.15, z:pz, s:sc, yaw:rng()*TAU, sway:0, tint:[0.95,0.98,1.02] });
        colliders.push({ x:px, z:pz, r:0.95*sc });
      }
      continue;
    }

    if (roll < 0.42 && s.h > 2.2) {
      // Pine vs Broadleaf biome mix
      const pineChance = clamp(0.28 + b.alpineBias * 0.8 + (s.h - 14) * 0.025, 0.18, 0.92);
      if (rng() < pineChance) {
        const sc = 0.82 + rng() * 1.05;
        const t = 0.85 + rng() * 0.3;
        props.pine.push({ x:px, y:s.h, z:pz, s:sc, yaw:rng()*TAU, sway:0.045, tint:[t*0.92, t*1.02, t*0.92] });
        colliders.push({ x:px, z:pz, r:0.55*sc });
      } else {
        const sc = 0.8 + rng() * 0.85;
        // Autumn gold/crimson trees in warm Autumn Groves!
        let tint;
        if (b.nTemp > 0.22 && rng() < 0.72) {
          tint = rng() < 0.5 ? [1.75, 1.05, 0.45] : [1.65, 0.62, 0.42];
        } else {
          const g = 0.86 + rng() * 0.28;
          tint = [g, g*1.04, g*0.88];
        }
        props.broadleaf.push({ x:px, y:s.h, z:pz, s:sc, yaw:rng()*TAU, sway:0.075, tint });
        colliders.push({ x:px, z:pz, r:0.6*sc });
      }
    } else if (roll < 0.52) {
      const sc = 0.75 + rng() * 1.45;
      const g = 0.88 + rng() * 0.24;
      props.rock.push({ x:px, y:s.h - 0.1, z:pz, s:sc, yaw:rng()*TAU, sway:0, tint:[g, g, g*0.98] });
      colliders.push({ x:px, z:pz, r:0.9*sc });
    } else if (roll < 0.94 && s.h > 2.2 && s.h < 42) {
      const sc = 0.75 + rng() * 0.65;
      const tint = rng() < 0.35 ? [1.12, 1.06, 0.92] : [0.95, 1.04, 0.9];
      props.tuft.push({ x:px, y:s.h, z:pz, s:sc, yaw:rng()*TAU, sway:0.12, tint });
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
        props.cottage.push({ x:px, y:s.h - 0.15, z:pz, s:1.0, yaw, sway:0, tint:[1,1,1] });
        colliders.push({ x:px, z:pz, r:3.4 });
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
        // Use signed road coordinate gradient for accurate outward normal & yaw
        const n = getRoadNormal(px, pz);
        const rx = px + n.x * (4.9 - s.dRoad);
        const rz = pz + n.z * (4.9 - s.dRoad);
        const rs = sampleWorld(rx, rz);
        const yaw = getRoadPropYaw(rx, rz);
        if (rs.rawH < SEA_LEVEL + 0.5) {
          props.rail.push({ x:rx, y:rs.h, z:rz, s:1.0, yaw, sway:0, tint:[1,1,1] });
        } else if (rng() < 0.24) {
          props.post.push({ x:rx, y:rs.h, z:rz, s:1.0, yaw: Math.atan2(n.x, -n.z), sway:0, tint:[1,1,1] });
        }
      }
    }
  }

  // Hand-placed iconic Whispering Mill inside its chunk
  for (const lm of LANDMARKS) {
    if (lm.x >= ox && lm.x < ox + CHUNK_SIZE && lm.z >= oz && lm.z < oz + CHUNK_SIZE) {
      if (lm.id === 'mill') {
        const y = sampleHeight(lm.x, lm.z);
        props.windmill.push({ x:lm.x, y:y - 0.1, z:lm.z, s:1.15, yaw:0.55, sway:0, tint:[1,1,1] });
        windmills.push({ x:lm.x, y:y + 9.2 * 1.15, z:lm.z, yaw:0.55, s:1.15 });
        colliders.push({ x:lm.x, z:lm.z, r:2.8 });
      } else if (lm.id !== 'valley') {
        const y = sampleHeight(lm.x, lm.z);
        props.cairn.push({ x:lm.x, y, z:lm.z, s:1.0, yaw:0.4, sway:0, tint:[1,1,1] });
      }
    }
  }

  // Spawn an authentic Trail Gate & a Jump Ramp right near spawn road so player sees rewards immediately!
  const tryAddGate = (gx, gz) => {
    if (gx < ox || gx >= ox + CHUNK_SIZE || gz < oz || gz >= oz + CHUNK_SIZE) return;
    const road = findNearestRoad(gx, gz);
    const yaw = getRoadPropYaw(road.x, road.z);
    const y = sampleHeight(road.x, road.z);
    props.gate.push({ x:road.x, y, z:road.z, s:1.05, yaw, sway:0, tint:[1,1,1] });
    gates.push({ x:road.x, y, z:road.z, yaw, passed:false, id:`${cx},${cz},${Math.round(road.x)}` });
  };
  const tryAddRamp = (rx, rz) => {
    const road = findNearestRoad(rx, rz);
    if (road.x < ox || road.x >= ox + CHUNK_SIZE || road.z < oz || road.z >= oz + CHUNK_SIZE) return;
    const s = sampleWorld(road.x, road.z);
    if (s.rawH < SEA_LEVEL + 1.5) return;
    // Align ramp tangent to the road; flip if needed so ride-up (-Z local) heads north (-Z world)
    let yaw = getRoadPropYaw(road.x, road.z);
    const upZ = -Math.cos(yaw);
    if (upZ > 0) yaw += PI;
    props.ramp.push({ x: road.x, y: s.h - 0.08, z: road.z, s: 1.0, yaw, sway: 0, tint: [1, 1, 1] });
    ramps.push({ x: road.x, y: s.h - 0.08, z: road.z, yaw });
  };

  if (cx === 0 && cz === -1) tryAddGate(0, -48);
  if (cx === -1 && cz === -2) tryAddRamp(0.5, -108);
  if (rng() < 0.2 && !(cx === 0 && cz === 0)) {
    const gx = ox + CHUNK_SIZE * 0.5, gz = oz + CHUNK_SIZE * 0.5;
    if (sampleWorld(gx, gz).dRoad < 24) tryAddGate(gx, gz);
  }
  if (rng() < 0.14 && !(cx === 0 && cz === 0)) {
    const rx = ox + 20 + rng() * (CHUNK_SIZE - 40);
    const rz = oz + 20 + rng() * (CHUNK_SIZE - 40);
    if (sampleWorld(rx, rz).dRoad < 24) tryAddRamp(rx, rz);
  }

  return {
    cx, cz, ox, oz, minY, maxY,
    vao, bufs: [bPos, bNorm, bData, bRoad, bIdx], count: idx.length,
    waterVAO, waterBufs, waterCount,
    props, colliders, gates, ramps, windmills,
  };
}

export function disposeChunk(gl, c) {
  gl.deleteVertexArray(c.vao);
  for (const b of c.bufs) gl.deleteBuffer(b);
  if (c.waterVAO) {
    gl.deleteVertexArray(c.waterVAO);
    for (const b of c.waterBufs) gl.deleteBuffer(b);
  }
}

export function ensureImmediateChunks(gl, x, z) {
  const pcx = Math.floor(x / CHUNK_SIZE);
  const pcz = Math.floor(z / CHUNK_SIZE);
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const k = chunkKey(pcx + dx, pcz + dz);
      if (!chunks.has(k)) chunks.set(k, buildChunk(gl, pcx + dx, pcz + dz));
    }
  }
}

export function updateChunkStreaming(gl, x, z) {
  const pcx = Math.floor(x / CHUNK_SIZE);
  const pcz = Math.floor(z / CHUNK_SIZE);

  // Queue closest missing chunks first (budgeted 2 per frame for zero stutter!)
  const missing = [];
  for (let dz = -CHUNK_RADIUS; dz <= CHUNK_RADIUS; dz++) {
    for (let dx = -CHUNK_RADIUS; dx <= CHUNK_RADIUS; dx++) {
      if (dx*dx + dz*dz > (CHUNK_RADIUS + 0.5) * (CHUNK_RADIUS + 0.5)) continue;
      const cx = pcx + dx, cz = pcz + dz;
      const k = chunkKey(cx, cz);
      if (!chunks.has(k)) missing.push({ cx, cz, d2: dx*dx + dz*dz });
    }
  }
  missing.sort((a, b) => a.d2 - b.d2);
  for (let i = 0; i < Math.min(2, missing.length); i++) {
    const m = missing[i];
    chunks.set(chunkKey(m.cx, m.cz), buildChunk(gl, m.cx, m.cz));
  }

  // Evict distant chunks cleanly
  const maxD2 = (CHUNK_RADIUS + 2) * (CHUNK_RADIUS + 2);
  for (const [k, c] of chunks) {
    const dx = c.cx - pcx, dz = c.cz - pcz;
    if (dx*dx + dz*dz > maxD2) {
      disposeChunk(gl, c);
      chunks.delete(k);
    }
  }
}
