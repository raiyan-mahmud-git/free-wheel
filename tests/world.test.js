import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../src/core/math.js';
import { getRoadCoords, getRoadNormal, getRoadPropYaw, findNearestRoad } from '../src/world/roads.js';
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

test('gate and rail yaw align within 3 degrees of road normal and tangent on 50 road points', () => {
  const rng = mulberry32(0xBEEFCAFE);
  let checked = 0;
  let maxGateErr = 0;
  let maxRailErr = 0;
  for (let i = 0; i < 200 && checked < 50; i++) {
    const sx = (rng() * 2 - 1) * 1500;
    const sz = (rng() * 2 - 1) * 1500;
    const p = findNearestRoad(sx, sz);
    const rc = getRoadCoords(p.x, p.z);
    // Skip exact 4-way intersections where two perpendicular roads cross
    if (Math.abs(Math.abs(rc.gx) - Math.abs(rc.gz)) < 4) continue;
    checked++;

    // Reference tangent from small finite step along the road level set
    const n = getRoadNormal(p.x, p.z);
    const yaw = getRoadPropYaw(p.x, p.z);

    // Instance shader rotation: (x*cos - z*sin, x*sin + z*cos)
    // Gate spans local X -> world (cos(yaw), sin(yaw)) must match road normal n
    const gx = Math.cos(yaw), gz = Math.sin(yaw);
    // Rail spans local Z -> world (-sin(yaw), cos(yaw)) must be perpendicular to n
    const rx = -Math.sin(yaw), rz = Math.cos(yaw);

    // Independent tangent check: road coordinate along a 0.25m step in rail direction should barely change
    const step = 0.25;
    const c0 = getRoadCoords(p.x, p.z);
    const c1 = getRoadCoords(p.x + rx * step, p.z + rz * step);
    const c2 = getRoadCoords(p.x + gx * step, p.z + gz * step);
    const dAlongTangent = Math.abs(c0.isNS ? (c1.wx - c0.wx) : (c1.wz - c0.wz));
    const dAlongNormal = Math.abs(c0.isNS ? (c2.wx - c0.wx) : (c2.wz - c0.wz));
    const railErrDeg = Math.atan2(dAlongTangent, dAlongNormal) * (180 / Math.PI);
    const gateErrDeg = Math.acos(Math.min(1, Math.abs(gx * n.x + gz * n.z))) * (180 / Math.PI);

    maxGateErr = Math.max(maxGateErr, gateErrDeg);
    maxRailErr = Math.max(maxRailErr, railErrDeg);
    assert.ok(gateErrDeg < 3.0, `Gate misaligned by ${gateErrDeg.toFixed(2)} deg at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
    assert.ok(railErrDeg < 3.0, `Rail misaligned by ${railErrDeg.toFixed(2)} deg at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
  }
  assert.equal(checked, 50);
});
