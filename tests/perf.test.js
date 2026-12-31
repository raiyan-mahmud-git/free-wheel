import test from 'node:test';
import assert from 'node:assert/strict';
import { Mat4, DEG } from '../src/core/math.js';
import { extractFrustumPlanes, isAABBInFrustum } from '../src/core/frustum.js';
import { interpolatePose } from '../src/core/state.js';
import { createQualityController } from '../src/core/quality.js';
import { sampleWorld } from '../src/world/terrain.js';
import {
  terrainMapColor,
  generateWorldMapPixels,
  generateMinimapTilePixels,
  MINIMAP_TILE_WORLD,
  MINIMAP_TILE_RES,
} from '../src/world/mapData.js';
import {
  CHUNK_SIZE,
  CHUNK_GRID_HIGH,
  CHUNK_GRID_LOW,
  STITCH_NORTH,
  STITCH_SOUTH,
  STITCH_WEST,
  STITCH_EAST,
  INSTANCE_STRIDE_FLOATS,
  buildGridIndices,
  generateChunkData,
  collectChunkTransferables,
} from '../src/world/chunkData.js';

test('interpolatePose lerps positions and wraps yaw/wheelRot across +/-PI', () => {
  const prev = {
    x: 0, y: 10, z: 0, speed: 5, yaw: 3.0, steer: -0.2, lean: -0.1,
    lookYaw: 0, lookPitch: -0.1, tuck: 0, forkComp: -0.02, brake: 0,
    wheelRot: 6.1, pedalPhase: 1.0,
  };
  const curr = {
    x: 10, y: 12, z: -20, speed: 15, yaw: -3.0, steer: 0.2, lean: 0.1,
    lookYaw: 0.4, lookPitch: 0.1, tuck: 1, forkComp: 0.02, brake: 1,
    wheelRot: 0.2, pedalPhase: 3.0,
  };
  const out = {};

  interpolatePose(prev, curr, 0.5, out);
  assert.equal(out.x, 5);
  assert.equal(out.y, 11);
  assert.equal(out.z, -10);
  assert.equal(out.speed, 10);
  // Shortest arc between +3.0 and -3.0 passes through +/-PI
  assert.ok(Math.abs(Math.abs(out.yaw) - Math.PI) < 1e-6, `Expected near +/-PI, got ${out.yaw}`);
  // Shortest arc for wheelRot across 2*PI wraps forward slightly past 2*PI (~6.29)
  assert.ok(out.wheelRot > 6.1 && out.wheelRot < 6.5, `Unexpected wheelRot: ${out.wheelRot}`);
});

test('frustum culling correctly classifies boxes inside and outside view', () => {
  const proj = Mat4.create();
  const view = Mat4.create();
  const vp = Mat4.create();
  Mat4.perspective(proj, 60 * DEG, 16 / 9, 0.5, 500);
  Mat4.lookAt(view, [0, 2, 0], [0, 2, -10], [0, 1, 0]);
  Mat4.multiply(vp, proj, view);
  const planes = extractFrustumPlanes(vp, new Float32Array(24));

  // Directly ahead
  assert.equal(isAABBInFrustum(planes, -5, 0, -50, 5, 10, -40), true);
  // Behind camera
  assert.equal(isAABBInFrustum(planes, -5, 0, 10, 5, 10, 20), false);
  // Far beyond far plane
  assert.equal(isAABBInFrustum(planes, -5, 0, -650, 5, 10, -600), false);
  // Far off to the right
  assert.equal(isAABBInFrustum(planes, 200, 0, -30, 220, 10, -20), false);
  // Far above camera
  assert.equal(isAABBInFrustum(planes, -5, 200, -20, 5, 220, -10), false);
  // Straddling near plane
  assert.equal(isAABBInFrustum(planes, -2, 0, -2, 2, 5, 2), true);
});

test('all 16 LOD 0 stitch masks are crack-free, non-overlapping, and CCW +Y', () => {
  const G = CHUNK_GRID_HIGH;
  const row = G + 1;
  const expectedArea = G * G * 2; // 2 * area (determinant sum)

  for (let mask = 0; mask < 16; mask++) {
    const idx = buildGridIndices(G, mask);
    assert.equal(idx.length % 3, 0, `mask ${mask}: index count not divisible by 3`);

    let twiceArea = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      assert.ok(a < row * row && b < row * row && c < row * row);

      const ax = a % row, az = Math.floor(a / row);
      const bx = b % row, bz = Math.floor(b / row);
      const cx = c % row, cz = Math.floor(c / row);

      // (b - a) x (c - a) Y component = bz'*cx' - bx'*cz'
      const det = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      assert.ok(det > 0, `mask ${mask} tri ${i / 3} has non-positive winding det=${det}`);
      twiceArea += det;

      // On stitched edges, ensure no T-junction (non-multiple-of-3) outer vertex is referenced
      const verts = [[ax, az], [bx, bz], [cx, cz]];
      for (const [vx, vz] of verts) {
        if ((mask & STITCH_NORTH) && vz === 0) assert.equal(vx % 3, 0, `mask ${mask}: bad north edge vert (${vx},${vz})`);
        if ((mask & STITCH_SOUTH) && vz === G) assert.equal(vx % 3, 0, `mask ${mask}: bad south edge vert (${vx},${vz})`);
        if ((mask & STITCH_WEST) && vx === 0) assert.equal(vz % 3, 0, `mask ${mask}: bad west edge vert (${vx},${vz})`);
        if ((mask & STITCH_EAST) && vx === G) assert.equal(vz % 3, 0, `mask ${mask}: bad east edge vert (${vx},${vz})`);
      }
    }

    assert.equal(twiceArea, expectedArea, `mask ${mask}: area mismatch (${twiceArea} !== ${expectedArea})`);
  }
});

test('worker chunk data matches main-thread sampleWorld and LOD 0/1 share exact edges', () => {
  const hi = generateChunkData(0, -1, 0, 1.0);
  const lo = generateChunkData(0, -1, 1, 1.0);
  const hiRow = CHUNK_GRID_HIGH + 1;
  const loRow = CHUNK_GRID_LOW + 1;

  // Every vertex of hi matches sampleWorld directly
  for (let iz = 0; iz <= CHUNK_GRID_HIGH; iz++) {
    for (let ix = 0; ix <= CHUNK_GRID_HIGH; ix++) {
      const vi = iz * hiRow + ix;
      const wx = hi.pos[vi * 3];
      const wy = hi.pos[vi * 3 + 1];
      const wz = hi.pos[vi * 3 + 2];
      const s = sampleWorld(wx, wz);
      assert.ok(Math.abs(wy - s.h) < 1e-5, `Height mismatch at (${wx}, ${wz})`);
    }
  }

  // Every vertex of LOD 1 matches the corresponding multiple-of-3 vertex of LOD 0 bit-for-bit
  for (let lz = 0; lz <= CHUNK_GRID_LOW; lz++) {
    for (let lx = 0; lx <= CHUNK_GRID_LOW; lx++) {
      const li = lz * loRow + lx;
      const hiIdx = (lz * 3) * hiRow + (lx * 3);
      assert.equal(lo.pos[li * 3], hi.pos[hiIdx * 3]);
      assert.equal(lo.pos[li * 3 + 1], hi.pos[hiIdx * 3 + 1]);
      assert.equal(lo.pos[li * 3 + 2], hi.pos[hiIdx * 3 + 2]);
    }
  }

  // Packed prop arrays are exact multiples of INSTANCE_STRIDE_FLOATS
  for (const [k, arr] of Object.entries(hi.propArrays)) {
    assert.equal(arr.length % INSTANCE_STRIDE_FLOATS, 0, `Prop ${k} stride mismatch`);
  }

  // All transferables are unique ArrayBuffers
  const transfers = collectChunkTransferables(hi);
  assert.ok(transfers.length >= 4);
  assert.equal(new Set(transfers).size, transfers.length);
});

test('worker worldmap and minimap pixel generators match direct terrainMapColor', () => {
  const res = 20;
  const range = 900;
  const mapPx = generateWorldMapPixels(0, -100, range, res);
  assert.equal(mapPx.length, res * res * 4);
  for (const [px, py] of [[0, 0], [10, 10], [19, 5]]) {
    const wx = 0 + ((px / res) - 0.5) * range * 2;
    const wz = -100 + ((py / res) - 0.5) * range * 2;
    const [r, g, b] = terrainMapColor(wx, wz);
    const i = (py * res + px) * 4;
    assert.equal(mapPx[i], r);
    assert.equal(mapPx[i + 1], g);
    assert.equal(mapPx[i + 2], b);
    assert.equal(mapPx[i + 3], 255);
  }

  const tile = generateMinimapTilePixels(-1, 0, MINIMAP_TILE_RES, MINIMAP_TILE_WORLD);
  assert.equal(tile.length, MINIMAP_TILE_RES * MINIMAP_TILE_RES * 4);
  const wx = -MINIMAP_TILE_WORLD + ((12 + 0.5) / MINIMAP_TILE_RES) * MINIMAP_TILE_WORLD;
  const wz = ((34 + 0.5) / MINIMAP_TILE_RES) * MINIMAP_TILE_WORLD;
  const [r, g, b] = terrainMapColor(wx, wz);
  const ti = (34 * MINIMAP_TILE_RES + 12) * 4;
  assert.equal(tile[ti], r);
  assert.equal(tile[ti + 1], g);
  assert.equal(tile[ti + 2], b);
});

test('auto quality controller steps down under sustained high frame time', () => {
  const events = [];
  const q = createQualityController({
    initialMode: 'auto',
    onChange: (mode, preset) => events.push(`${mode}:${preset.id}`),
  });
  assert.equal(q.getEffectiveKey(), 'high');

  // Warm-up period (0..3s) does not downgrade
  for (let t = 0; t < 2900; t += 100) q.update(35, t);
  assert.equal(q.getEffectiveKey(), 'high');

  // Sustained slow frames (~35ms) downgrade high -> medium -> low
  for (let t = 3100; t < 12000; t += 100) q.update(35, t);
  assert.equal(q.getEffectiveKey(), 'low');
  assert.deepEqual(events, ['auto:medium', 'auto:low']);

  // Switching to manual 'high' overrides immediately
  q.setMode('high');
  assert.equal(q.getEffectiveKey(), 'high');
});

test('quality presets and LOD keep colliders, gameplay objects, and prop positions identical', () => {
  // Sample chunks covering spawn gate (-0,-1), ramp (-1,-2), windmill (-3,-2), bridge (3,-4), and open forest
  const coords = [[0, -1], [-1, -2], [-3, -2], [3, -4], [1, 1]];
  const solidProps = ['pine', 'broadleaf', 'rock', 'cottage', 'windmill', 'post', 'rail', 'gate', 'ramp', 'cairn'];

  for (const [cx, cz] of coords) {
    const high = generateChunkData(cx, cz, 0, 1.0);
    const variants = [
      generateChunkData(cx, cz, 0, 0.75), // Medium
      generateChunkData(cx, cz, 0, 0.5),  // Low
      generateChunkData(cx, cz, 1, 1.0),  // High LOD 1
      generateChunkData(cx, cz, 1, 0.5),  // Low LOD 1
    ];

    for (const v of variants) {
      assert.deepEqual(v.colliders, high.colliders, `colliders differ at (${cx},${cz}) lod=${v.lod} d=${v.propDensity}`);
      assert.deepEqual(v.gates, high.gates, `gates differ at (${cx},${cz}) lod=${v.lod} d=${v.propDensity}`);
      assert.deepEqual(v.ramps, high.ramps, `ramps differ at (${cx},${cz}) lod=${v.lod} d=${v.propDensity}`);
      assert.deepEqual(v.windmills, high.windmills, `windmills differ at (${cx},${cz}) lod=${v.lod} d=${v.propDensity}`);

      // Every collidable/structural prop must match identically (no invisible colliders!)
      for (const k of solidProps) {
        assert.deepEqual(
          v.propArrays[k],
          high.propArrays[k],
          `prop ${k} differs at (${cx},${cz}) lod=${v.lod} d=${v.propDensity}`
        );
      }

      // Decorative tufts may be thinned/omitted, but every tuft that remains must match a High tuft exactly
      if (v.lod === 1) {
        assert.equal(v.propArrays.tuft, undefined, `LOD 1 should omit tufts at (${cx},${cz})`);
      } else if (v.propArrays.tuft && high.propArrays.tuft) {
        const hiTufts = new Set();
        for (let i = 0; i < high.propArrays.tuft.length; i += INSTANCE_STRIDE_FLOATS) {
          hiTufts.add(Array.from(high.propArrays.tuft.subarray(i, i + INSTANCE_STRIDE_FLOATS)).join(','));
        }
        assert.ok(v.propArrays.tuft.length <= high.propArrays.tuft.length);
        for (let i = 0; i < v.propArrays.tuft.length; i += INSTANCE_STRIDE_FLOATS) {
          const sig = Array.from(v.propArrays.tuft.subarray(i, i + INSTANCE_STRIDE_FLOATS)).join(',');
          assert.ok(hiTufts.has(sig), `Remaining tuft shifted at (${cx},${cz}) d=${v.propDensity}`);
        }
      }
    }
  }
});
