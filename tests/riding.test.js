import test from 'node:test';
import assert from 'node:assert/strict';
import { TUNING, createDefaultTuning } from '../src/game/tuning.js';
import {
  updateSteeringInput,
  computeTargetLean,
  selectAutoGear,
  computeCadence,
  updateStamina,
  evaluateCrestLaunch,
  evaluateLandingQuality,
  resolveObstacleCollision,
  applyMotionPreference,
} from '../src/game/mechanics.js';

test('auto-gear hysteresis and cooldown prevent oscillation on a constant slope', () => {
  const dt = 1 / 60;
  let gear = 3;
  let cooldown = 0;
  const history = [];

  // Test across borderline speeds right near shift thresholds on a steady 8% climb
  const testSpeeds = [5.8, 6.2, 6.4, 7.6, 8.2, 9.0];
  for (const speed of testSpeeds) {
    gear = 3;
    cooldown = 0;
    let shifts = 0;
    for (let i = 0; i < 600; i++) {
      const r = selectAutoGear(gear, speed, 0.08, cooldown, dt, TUNING);
      if (r.shifted) {
        shifts++;
        assert.equal(cooldown, 0, 'Should not shift while cooldown is active');
      }
      gear = r.gear;
      cooldown = r.cooldown;
    }
    history.push(shifts);
    assert.ok(shifts <= 2, `Gear oscillated (${shifts} shifts) at constant speed=${speed} on 8% slope`);
  }

  // Genuine fast speed upshifts, genuine slow speed downshifts
  let up = selectAutoGear(2, 9.5, 0.0, 0, dt, TUNING);
  assert.equal(up.shifted, true);
  assert.equal(up.gear, 3);
  assert.ok(up.cooldown > 0);

  let down = selectAutoGear(5, 3.0, 0.0, 0, dt, TUNING);
  assert.equal(down.shifted, true);
  assert.equal(down.gear, 4);
});

test('stamina stays in [0, 1], drains on sprint/climb, recovers on coast/draft, never stops rider', () => {
  const dt = 1 / 60;
  let stam = 1.0;
  let wasSprinting = false;

  // Heavy sprint + climb empties stamina cleanly to 0 without going negative
  for (let i = 0; i < 600; i++) {
    const r = updateStamina(stam, {
      dt, pedal: true, wantSprint: true, wasSprinting,
      tuck: 0, slopeGrade: 0.12, speed: 6, grounded: true,
    }, TUNING);
    stam = r.stamina;
    wasSprinting = r.sprinting;
    assert.ok(stam >= 0 && stam <= 1, `stamina out of bounds: ${stam}`);
  }
  assert.equal(stam, 0);

  // When empty, power multiplier slows rider but remains strictly positive
  const empty = updateStamina(0, {
    dt, pedal: true, wantSprint: true, wasSprinting: false,
    tuck: 0, slopeGrade: 0.0, speed: 4, grounded: true,
  }, TUNING);
  assert.equal(empty.exhausted, true);
  assert.equal(empty.sprinting, false);
  assert.ok(empty.powerMult > 0.3 && empty.powerMult < 1.0);
  assert.ok(empty.maxSpeedMult > 0.5 && empty.maxSpeedMult < 1.0);

  // Drafting/tucking at speed recovers faster than cruising
  const cruiseRec = updateStamina(0.4, {
    dt: 1.0, pedal: true, wantSprint: false, wasSprinting: false,
    tuck: 0, slopeGrade: 0, speed: 6, grounded: true,
  }, TUNING);
  const draftRec = updateStamina(0.4, {
    dt: 1.0, pedal: true, wantSprint: false, wasSprinting: false,
    tuck: 1, slopeGrade: 0, speed: 15, grounded: true,
  }, TUNING);
  assert.ok(draftRec.drafting);
  assert.ok(draftRec.stamina > cruiseRec.stamina);
  assert.ok(draftRec.stamina <= 1);
});

test('steering ramps smoothly, returns to center faster, and leans with speed/turn rate', () => {
  const dt = 1 / 60;
  let steer = 0;
  steer = updateSteeringInput(steer, 1, dt, TUNING);
  assert.ok(steer > 0 && steer < 0.25, 'Should ramp smoothly rather than snap to 1');
  for (let i = 0; i < 30; i++) steer = updateSteeringInput(steer, 1, dt, TUNING);
  assert.equal(steer, 1);

  const returned = updateSteeringInput(steer, 0, dt, TUNING);
  assert.ok(returned < 1 && returned > 0.7);
  assert.ok((1 - returned) > updateSteeringInput(0, 1, dt, TUNING), 'Return to center should be faster than ramp-up');

  const slowLean = Math.abs(computeTargetLean(3, 1.0, 1, TUNING));
  const fastLean = Math.abs(computeTargetLean(18, 0.8, 1, TUNING));
  assert.ok(fastLean > slowLean, 'Higher speed cornering should produce greater banking lean');
  assert.ok(fastLean <= TUNING.steering.maxLean + 1e-9);
});

test('cadence returns 0 when coasting/airborne and reasonable RPM when pedaling', () => {
  assert.equal(computeCadence(10, 4, false, true, TUNING), 0);
  assert.equal(computeCadence(10, 4, true, false, TUNING), 0);
  const rpm = computeCadence(9.8, 4, true, true, TUNING);
  assert.ok(rpm >= 70 && rpm <= 100, `Unexpected sweet-spot RPM: ${rpm}`);
});

test('collisions slide on glancing hit, stop harder head-on, and ignore jumped obstacles', () => {
  const tree = { x: 0, z: -10, r: 0.6 };

  // Glancing brush near edge (moving mostly along -Z)
  const glance = resolveObstacleCollision(
    { x: 0.95, z: -9.5, y: 0, groundH: 0, dirX: 0, dirZ: -1, speed: 12 },
    tree,
    TUNING,
  );
  assert.equal(glance.collided, true);
  assert.equal(glance.hardCrash, false);
  assert.ok(glance.speed > 7.0, `Glancing hit lost too much speed: ${glance.speed}`);

  // Direct head-on high-speed hit triggers soft crash
  const headOn = resolveObstacleCollision(
    { x: 0, z: -9.4, y: 0, groundH: 0, dirX: 0, dirZ: -1, speed: 16 },
    tree,
    TUNING,
  );
  assert.equal(headOn.collided, true);
  assert.equal(headOn.hardCrash, true);
  assert.ok(headOn.speed < glance.speed);

  // Jumping clearly over a low obstacle ignores collision
  const jumpOver = resolveObstacleCollision(
    { x: 0, z: -9.6, y: 1.5, groundH: 0, dirX: 0, dirZ: -1, speed: 10 },
    tree,
    TUNING,
  );
  assert.equal(jumpOver.collided, false);
});

test('crest launch uses slope change and landing quality distinguishes clean vs heavy', () => {
  const flat = evaluateCrestLaunch({ slopeAhead: 0.0, slopeCurrent: 0.0, speed: 14, grounded: true }, TUNING);
  assert.equal(flat.launch, false);

  const crest = evaluateCrestLaunch({ slopeAhead: -0.10, slopeCurrent: 0.08, speed: 12, grounded: true }, TUNING);
  assert.equal(crest.launch, true);
  assert.ok(crest.launchVy > 1.0);

  assert.equal(evaluateLandingQuality(4.5, TUNING).quality, 'clean');
  assert.equal(evaluateLandingQuality(12.0, TUNING).quality, 'heavy');
});

test('fixed-step physics gives identical results at 60 Hz and 144 Hz display rates', () => {
  const fixedDt = 1 / 60;
  const tuning = createDefaultTuning();

  function simulate(displayHz, totalSeconds) {
    const frameDt = 1 / displayHz;
    let accum = 0;
    let simTime = 0;
    let x = 0, z = 0, speed = 0, yaw = 0, gear = 3, cooldown = 0, stamina = 1, steerIn = 0, wasSprinting = false;
    const totalFrames = Math.floor(totalSeconds * displayHz);

    for (let f = 0; f < totalFrames; f++) {
      accum += frameDt;
      while (accum >= fixedDt) {
        simTime += fixedDt;
        const slopeGrade = Math.sin(z * 0.02) * 0.08;
        const st = updateStamina(stamina, {
          dt: fixedDt, pedal: true, wantSprint: z > -40, wasSprinting,
          tuck: 0, slopeGrade, speed, grounded: true,
        }, tuning);
        stamina = st.stamina;
        wasSprinting = st.sprinting;

        const g = selectAutoGear(gear, speed, slopeGrade, cooldown, fixedDt, tuning);
        gear = g.gear;
        cooldown = g.cooldown;

        const targetSteer = Math.sin(simTime * 0.6) > 0.7 ? 1 : 0;
        steerIn = updateSteeringInput(steerIn, targetSteer, fixedDt, tuning);

        const maxS = tuning.gears.maxSpeed[gear] * (st.sprinting ? tuning.gears.sprintSpeedMult : 1) * st.maxSpeedMult;
        const accel = -9.81 * slopeGrade * tuning.gears.gravityScale + tuning.gears.torque[gear] * st.powerMult * (1 - Math.min(1, speed / maxS)) - tuning.gears.aeroCdA * speed * speed;
        speed = Math.max(0, Math.min(32, speed + accel * fixedDt));
        yaw += steerIn * 0.4 * fixedDt;
        x += -Math.sin(yaw) * speed * fixedDt;
        z += -Math.cos(yaw) * speed * fixedDt;
        accum -= fixedDt;
      }
    }
    return { x, z, speed, yaw, gear, stamina };
  }

  // Run exact 10s (600 fixed steps at both 60 Hz and 144 Hz -> 1440 frames)
  const r60 = simulate(60, 10);
  const r144 = simulate(144, 10);

  // Within at most 1 fixed tick of float-accumulation boundary difference
  assert.ok(Math.abs(r60.x - r144.x) < 0.25, `60Hz x=${r60.x} vs 144Hz x=${r144.x}`);
  assert.ok(Math.abs(r60.z - r144.z) < 0.25, `60Hz z=${r60.z} vs 144Hz z=${r144.z}`);
  assert.ok(Math.abs(r60.speed - r144.speed) < 0.05, `60Hz speed=${r60.speed} vs 144Hz speed=${r144.speed}`);
  assert.equal(r60.gear, r144.gear);
  assert.ok(Math.abs(r60.stamina - r144.stamina) < 0.01);
});

test('reduced-motion disables head bob and camera shake', () => {
  const normal = applyMotionPreference(0.04, 0.5, false);
  assert.equal(normal.bobAmp, 0.04);
  assert.equal(normal.shakeAmt, 0.5);

  const reduced = applyMotionPreference(0.04, 0.5, true);
  assert.equal(reduced.bobAmp, 0);
  assert.equal(reduced.shakeAmt, 0);
});
