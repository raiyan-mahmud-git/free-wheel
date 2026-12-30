import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../src/core/math.js';
import { getRoadCoords, findNearestRoad } from '../src/world/roads.js';
import { SURF, getBiomeWeights, getBiomeName, sampleWorld, sampleHeight } from '../src/world/terrain.js';

test('same input produces deterministic height, biome, and road coordinates', () => {
  const pts = [
    [0, 0],
    [123.4, -567.8],
    [-420, 310],
    [1500, -980],
    [-2048.5, -1024.25],
  ];
  for (const [x, z] of pts) {
    assert.equal(sampleHeight(x, z), sampleHeight(x, z));
    assert.deepEqual(getRoadCoords(x, z), getRoadCoords(x, z));
    assert.deepEqual(getBiomeWeights(x, z), getBiomeWeights(x, z));
    const h = sampleHeight(x, z);
    assert.equal(getBiomeName(x, z, h), getBiomeName(x, z, h));
    assert.deepEqual(sampleWorld(x, z), sampleWorld(x, z));
  }
});

test('getRoadCoords returns smooth unwrapped coords consistent with wrapped offsets', () => {
  const pts = [[0, 0], [123.4, -567.8], [-420, 310], [888, 999]];
  for (const [x, z] of pts) {
    const r = getRoadCoords(x, z);
    assert.ok(Number.isFinite(r.wx) && Number.isFinite(r.wz));
    assert.ok(Number.isFinite(r.twx) && Number.isFinite(r.twz));
    const gx = (((r.wx + 180) % 360) + 360) % 360 - 180;
    const gz = (((r.wz + 180) % 360) + 360) % 360 - 180;
    assert.ok(Math.abs(gx - r.gx) < 1e-9);
    assert.ok(Math.abs(gz - r.gz) < 1e-9);
  }
});

test('(0, 0) is on a paved road', () => {
  const w = sampleWorld(0, 0);
  assert.equal(w.dRoad, 0);
  assert.equal(w.surf, SURF.ASPHALT);
});

test('sampleHeight returns finite numbers over a wide grid', () => {
  for (let z = -3000; z <= 3000; z += 150) {
    for (let x = -3000; x <= 3000; x += 150) {
      const h = sampleHeight(x, z);
      assert.ok(Number.isFinite(h), `Non-finite height at (${x}, ${z}): ${h}`);
    }
  }
});

test('findNearestRoad returns a point with dRoad < 2.5 for 200 random starts', () => {
  const rng = mulberry32(0x12345678);
  const failures = [];
  for (let i = 0; i < 200; i++) {
    const sx = (rng() * 2 - 1) * 2000;
    const sz = (rng() * 2 - 1) * 2000;
    const res = findNearestRoad(sx, sz);
    const dRoad = getRoadCoords(res.x, res.z).dRoad;
    if (!(dRoad < 2.5)) {
      failures.push({ i, sx, sz, rx: res.x, rz: res.z, dRoad });
    }
  }
  assert.equal(
    failures.length,
    0,
    `findNearestRoad failed for ${failures.length}/200 starts. First few: ${JSON.stringify(failures.slice(0, 5))}`
  );
});
