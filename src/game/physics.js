import { TAU, clamp, lerp, wrapAngle } from '../core/math.js';
import { SEA_LEVEL, SURF, SURF_META, getBiomeName, sampleWorld, sampleHeight } from '../world/terrain.js';
import { LANDMARKS } from '../world/landmarks.js';
import { CHUNK_SIZE, chunks, chunkKey } from '../world/chunks.js';
import { state } from '../core/state.js';
import { keys } from '../core/input.js';
import { audio } from '../audio/audio.js';
import { getAtmosphere } from '../render/atmosphere.js';
import { evaluateRamp } from './ramp.js';

export const GEAR_MAX_SPEED = [0, 4.6, 6.2, 8.0, 9.8, 11.8, 13.9, 16.0, 18.6]; // m/s flat sweet spot
export const GEAR_TORQUE    = [0, 11.5, 9.8, 8.2, 7.0, 6.0, 5.1, 4.4, 3.8];

let prevBiome = state.biome;
export function stepPhysics(dt, { isDragging, isPointerLocked, showToast }) {
  if (!state.started || state.mapOpen) return;

  const pedal = !!(keys['KeyW'] || keys['ArrowUp']);
  const brakeKey = !!(keys['KeyS'] || keys['ArrowDown']);
  const left = !!(keys['KeyA'] || keys['ArrowLeft']);
  const right = !!(keys['KeyD'] || keys['ArrowRight']);
  const sprintKey = !!(keys['ShiftLeft'] || keys['ShiftRight']);
  const tuckKey = !!(keys['KeyC'] || keys['ControlLeft']);
  const hopKey = !!keys['Space'];

  // Current terrain sample
  const ws = sampleWorld(state.x, state.z);
  state.surface = ws.surf;
  const sm = SURF_META[ws.surf];

  // Forward unit vector (yaw=0 faces -Z)
  const fx = -Math.sin(state.yaw);
  const fz = -Math.cos(state.yaw);

  // Slope along heading
  const aheadH = sampleHeight(state.x + fx * 1.4, state.z + fz * 1.4);
  const behindH = sampleHeight(state.x - fx * 1.4, state.z - fz * 1.4);
  const slopeGrade = clamp((aheadH - behindH) / 2.8, -0.45, 0.45);
  state.slope = lerp(state.slope, slopeGrade * 100, dt * 8);

  // Stamina & sprint
  const sprinting = pedal && sprintKey && state.stamina > 0.04;
  state.sprint = sprinting;
  if (sprinting) state.stamina = Math.max(0, state.stamina - dt * 0.22);
  else state.stamina = Math.min(1, state.stamina + dt * (pedal ? 0.075 : 0.16));

  // Aero tuck smoothness
  state.tuck = lerp(state.tuck, tuckKey && !sprinting ? 1 : 0, dt * 7);

  // Auto-gear shifting for effortless open-world flow
  if (state.autoGear && pedal && state.grounded) {
    const absS = Math.max(0, state.speed);
    let ideal = 1;
    for (let g = 1; g <= 8; g++) {
      if (absS > GEAR_MAX_SPEED[g] * 0.72) ideal = Math.min(8, g + 1);
    }
    if (slopeGrade > 0.11) ideal = Math.max(1, ideal - 2);
    else if (slopeGrade > 0.06) ideal = Math.max(1, ideal - 1);
    if (ideal !== state.gear) state.gear = ideal;
  }

  // Longitudinal forces (gravity on slope + pedaling + aero drag + rolling resistance)
  let accel = -9.81 * slopeGrade * 0.92;

  const isDeepWater = ws.rawH < SEA_LEVEL - 0.8 && ws.surf === SURF.WATER;
  if (pedal && state.grounded) {
    const maxS = GEAR_MAX_SPEED[state.gear] * (sprinting ? 1.24 : 1.0);
    const ratio = clamp(1.0 - Math.max(0, state.speed) / maxS, 0, 1);
    const torque = GEAR_TORQUE[state.gear] * (sprinting ? 1.42 : 1.0);
    accel += torque * (0.28 + 0.72 * ratio) * (isDeepWater ? 0.35 : 1.0);
  }

  // Braking & gentle walk-back reverse when stopped
  state.brake = lerp(state.brake, brakeKey ? 1 : 0, dt * 14);
  if (brakeKey) {
    if (state.speed > 0.35) {
      accel -= (state.grounded ? 14.5 : 1.5);
    } else if (state.grounded) {
      state.speed = lerp(state.speed, -2.4, dt * 4.5);
    }
  }

  // Aero drag (dramatically lower in aero tuck for 70-95 km/h descents!)
  const cdA = lerp(0.0155, 0.0092, state.tuck) * (sprinting ? 1.12 : 1.0);
  accel -= cdA * state.speed * Math.abs(state.speed);

  // Rolling drag by surface
  if (state.grounded) {
    const roll = sm.drag * 9.81 * (isDeepWater ? 2.6 : 1.0);
    if (Math.abs(state.speed) > 0.08) accel -= Math.sign(state.speed) * roll;
    else if (!pedal && !brakeKey && Math.abs(slopeGrade) < 0.025) state.speed *= 0.85;
  }

  state.speed += accel * dt;
  state.speed = clamp(state.speed, -3.2, 32.0); // max ~115 km/h crazy alpine dive!

  // Steering & realistic counter-steer feel + banking lean
  const steerIn = (left ? 1 : 0) - (right ? 1 : 0);
  state.steer = lerp(state.steer, steerIn * 0.34, dt * 10);
  const spdFactor = clamp(Math.abs(state.speed) / 3.5, 0.25, 1.0);
  const highSpdDamp = 1.0 / (1.0 + Math.abs(state.speed) * 0.055);
  const turnRate = steerIn * (state.speed >= -0.1 ? 1 : -1) * 2.05 * spdFactor * highSpdDamp;
  state.yaw = wrapAngle(state.yaw + turnRate * dt);

  const targetLean = -steerIn * clamp(Math.abs(state.speed) / 14, 0, 1) * 0.28;
  state.lean = lerp(state.lean, targetLean, dt * 8.5);

  // Gentle auto-center of free-look when riding fast and not actively dragging
  if (!isDragging() && !isPointerLocked() && Math.abs(state.speed) > 4.0) {
    state.lookYaw = lerp(state.lookYaw, 0, dt * 0.85);
  }

  // Integrate horizontal position
  const prevX = state.x;
  const prevZ = state.z;
  const nfx = -Math.sin(state.yaw);
  const nfz = -Math.cos(state.yaw);
  state.x += nfx * state.speed * dt;
  state.z += nfz * state.speed * dt;
  if (state.grounded && state.speed > 0.2) state.distance += state.speed * dt;
  const kmh = Math.max(0, state.speed * 3.6);
  if (kmh > state.topSpeed) state.topSpeed = kmh;

  // Check stunt ramps for sick air!
  const cx = Math.floor(state.x / CHUNK_SIZE);
  const cz = Math.floor(state.z / CHUNK_SIZE);
  let rampH = -Infinity;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ch = chunks.get(chunkKey(cx + dx, cz + dz));
      if (!ch) continue;
      // Soft collisions with trees, boulders, cottages, windmills
      for (const c of ch.colliders) {
        const rx = state.x - c.x, rz = state.z - c.z;
        const d2 = rx*rx + rz*rz;
        const minR = c.r + 0.55;
        if (d2 < minR * minR && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          state.x = c.x + (rx / d) * minR;
          state.z = c.z + (rz / d) * minR;
          if (state.speed > 3.5) {
            state.speed *= 0.52;
            state.forkVel -= 4.5;
            audio.thump(0.65);
          } else {
            state.speed *= 0.25;
          }
        }
      }
      // Trail Gates discovery (persisted across chunk unloads via state.passedGates)
      for (const g of ch.gates) {
        if (!state.passedGates.has(g.id) && Math.hypot(state.x - g.x, state.z - g.z) < 5.2) {
          g.passed = true;
          state.passedGates.add(g.id);
          state.gatesPassed = state.passedGates.size;
          state.stamina = Math.min(1, state.stamina + 0.45);
          state.speed = Math.min(30, state.speed + 2.4);
          audio.chime();
          showToast(`Trail Gate #${state.gatesPassed}`, 'Stamina Boost!');
        }
      }
      // Stunt jump ramp surface elevation, solid back/sides, and front-lip launch
      for (const r of ch.ramps) {
        const res = evaluateRamp(r, state.x, state.z, prevX, prevZ, state.y, nfx, nfz, state.speed, state.grounded);
        if (!res.hit) continue;
        if (res.blocked) {
          state.x = res.pushX;
          state.z = res.pushZ;
          if (state.speed > 3.5) {
            state.speed *= 0.45;
            state.forkVel -= 4.5;
            audio.thump(0.65);
          } else {
            state.speed *= 0.2;
          }
        } else {
          rampH = Math.max(rampH, res.height);
          if (res.launch) {
            state.vy = 3.2 + Math.min(6.5, state.speed * 0.35);
            state.grounded = false;
            audio.thump(0.35);
          }
        }
      }
    }
  }

  // Vertical physics + bunny hop + suspension spring
  const groundH = Math.max(sampleHeight(state.x, state.z), SEA_LEVEL - 0.55, rampH);
  if (hopKey && state.grounded) {
    state.vy = 4.65;
    state.grounded = false;
    state.forkVel -= 2.0;
    audio.thump(0.3);
  }

  if (!state.grounded) {
    state.airTime += dt;
    state.vy -= 14.5 * dt;
    state.y += state.vy * dt;
    if (state.y <= groundH) {
      state.y = groundH;
      const impact = clamp(-state.vy / 9.0, 0.15, 1.0);
      state.forkVel -= impact * 7.5;
      audio.thump(impact);
      if (state.airTime > 0.45) {
        if (state.airTime > state.bestAir) state.bestAir = state.airTime;
        showToast(`${state.airTime.toFixed(2)}s Air Time`, 'Clean Landing!');
      }
      state.vy = 0;
      state.airTime = 0;
      state.grounded = true;
    }
  } else {
    const dy = groundH - state.y;
    if (dy < -0.55 && state.speed > 7.0) {
      // Launch naturally off steep crests at high speed!
      state.grounded = false;
      state.vy = Math.max(0.5, state.speed * -slopeGrade * 0.45);
    } else {
      state.y = lerp(state.y, groundH, clamp(dt * 24, 0, 1));
    }
  }

  // Suspension spring-damper physics
  const bump = state.grounded ? Math.sin(state.x * 1.9 + state.z * 1.3) * sm.vib * clamp(Math.abs(state.speed) / 8, 0, 1) * 0.35 : 0;
  state.forkVel += (-state.forkComp * 58 - state.forkVel * 11 + bump * 12) * dt;
  state.forkComp = clamp(state.forkComp + state.forkVel * dt, -0.09, 0.04);

  // Spin front wheel & pedaling cadence
  state.wheelRot = (state.wheelRot + (state.speed / 0.355) * dt) % TAU;
  if (pedal && state.grounded) state.pedalPhase += dt * (4.2 + Math.abs(state.speed) * 0.32);
  if (state.bellAnim > 0) state.bellAnim = Math.max(0, state.bellAnim - dt * 3.5);

  // Biome change & Landmark discoveries
  const bn = getBiomeName(state.x, state.z, state.y);
  if (bn !== prevBiome) {
    prevBiome = bn;
    state.biome = bn;
    showToast(bn, 'Entering Region');
  }
  for (const lm of LANDMARKS) {
    if (!lm.found && Math.hypot(state.x - lm.x, state.z - lm.z) < 22) {
      lm.found = true;
      audio.chime();
      showToast(lm.name, `Landmark Discovered · ${lm.desc}`);
    }
  }

  const atm = getAtmosphere(state.timeOfDay);
  audio.update(dt, state.speed, ws.surf, state.grounded, pedal, state.tuck > 0.4, atm.nightAmt);
}
