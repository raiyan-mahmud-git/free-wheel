import { TAU, clamp, lerp, wrapAngle } from '../core/math.js';
import { SEA_LEVEL, SURF, getBiomeName, sampleWorld, sampleHeight } from '../world/terrain.js';
import { LANDMARKS } from '../world/landmarks.js';
import { CHUNK_SIZE, chunks, chunkKey } from '../world/chunks.js';
import { state } from '../core/state.js';
import { keys } from '../core/input.js';
import { audio } from '../audio/audio.js';
import { getAtmosphere } from '../render/atmosphere.js';
import { evaluateRamp } from './ramp.js';
import { TUNING } from './tuning.js';
import {
  updateSteeringInput,
  computeTargetLean,
  selectAutoGear,
  computeCadence,
  updateStamina,
  evaluateCrestLaunch,
  evaluateLandingQuality,
  resolveObstacleCollision,
} from './mechanics.js';

export const GEAR_MAX_SPEED = TUNING.gears.maxSpeed;
export const GEAR_TORQUE = TUNING.gears.torque;

let prevBiome = state.biome;

export function stepPhysics(dt, ctx = {}) {
  const {
    isDragging = () => false,
    isPointerLocked = () => false,
    isTouchLooking = () => false,
    showToast = () => {},
    pad = null,
    targetState = state,
  } = ctx;

  const s = targetState;
  if (!s.started || s.mapOpen) return;

  const gCfg = TUNING.gears;
  const stCfg = TUNING.steering;
  const jCfg = TUNING.jumps;
  const cCfg = TUNING.collisions;
  const camCfg = TUNING.camera;

  // Merge keyboard/touch + optional analog gamepad inputs
  const pedalKey = !!(keys['KeyW'] || keys['ArrowUp']);
  const throttle = clamp(Math.max(pedalKey ? 1 : 0, pad ? pad.throttle : 0), 0, 1);
  const pedal = throttle > 0.08;
  const brakeKey = !!(keys['KeyS'] || keys['ArrowDown']);
  const brakeAmt = clamp(Math.max(brakeKey ? 1 : 0, pad ? pad.brake : 0), 0, 1);
  const left = !!(keys['KeyA'] || keys['ArrowLeft']);
  const right = !!(keys['KeyD'] || keys['ArrowRight']);
  const kbSteer = (left ? 1 : 0) - (right ? 1 : 0);
  const rawSteerTarget = (pad && Math.abs(pad.steer) > Math.abs(kbSteer)) ? pad.steer : kbSteer;
  const wantSprint = !!(keys['ShiftLeft'] || keys['ShiftRight'] || (pad && pad.sprint));
  const wantTuck = !!(keys['KeyC'] || keys['ControlLeft'] || (pad && pad.tuck));
  const hopKey = !!(keys['Space'] || (pad && pad.hop));

  // Soft-crash quick recovery timer
  if (s.crashTimer > 0) s.crashTimer = Math.max(0, s.crashTimer - dt);
  const recovering = s.crashTimer > 0;

  // Current terrain & surface tuning
  const ws = sampleWorld(s.x, s.z);
  s.surface = ws.surf;
  const sm = TUNING.surfaces[ws.surf] || TUNING.surfaces[SURF.GRASS];

  // Forward unit vector (yaw=0 faces -Z)
  const fx = -Math.sin(s.yaw);
  const fz = -Math.cos(s.yaw);

  // Slope along heading + short lookahead for convex crest launch detection
  const behindH = sampleHeight(s.x - fx * 1.4, s.z - fz * 1.4);
  const hereH = sampleHeight(s.x, s.z);
  const aheadH = sampleHeight(s.x + fx * 1.4, s.z + fz * 1.4);
  const farAheadH = sampleHeight(s.x + fx * 3.0, s.z + fz * 3.0);
  const slopeGrade = clamp((aheadH - behindH) / 2.8, -0.45, 0.45);
  const slopeAhead = clamp((farAheadH - hereH) / 3.0, -0.45, 0.45);
  s.slope = lerp(s.slope, slopeGrade * 100, dt * 8);

  // Stamina (climbing/sprinting drain; coasting/drafting recover; empty slows but never stops)
  const stamRes = updateStamina(s.stamina, {
    dt,
    pedal: pedal && !recovering,
    wantSprint: wantSprint && !recovering,
    wasSprinting: s.sprint,
    tuck: s.tuck,
    slopeGrade,
    speed: s.speed,
    grounded: s.grounded,
  }, TUNING);
  s.stamina = stamRes.stamina;
  s.sprint = stamRes.sprinting;
  s.drafting = stamRes.drafting;
  s.exhausted = stamRes.exhausted;

  // Aero tuck smoothness
  s.tuck = lerp(s.tuck, (wantTuck && !s.sprint && !recovering) ? 1 : 0, dt * 7);

  // Auto-gear shifting with hysteresis & cooldown (no slope flicker)
  if (s.autoGear && s.grounded) {
    const gRes = selectAutoGear(s.gear, s.speed, slopeGrade, s.shiftCooldown, dt, TUNING);
    s.shiftCooldown = gRes.cooldown;
    if (gRes.shifted) s.gear = gRes.gear;
  } else {
    s.shiftCooldown = Math.max(0, s.shiftCooldown - dt);
  }

  // Real pedaling cadence (RPM)
  s.cadence = computeCadence(s.speed, s.gear, pedal && !recovering, s.grounded, TUNING);

  // Longitudinal forces: gravity + pedaling + braking + aero + surface rolling resistance
  let accel = -9.81 * slopeGrade * gCfg.gravityScale;
  const isDeepWater = ws.rawH < SEA_LEVEL - gCfg.deepWaterDepth && ws.surf === SURF.WATER;

  if (pedal && s.grounded && !recovering) {
    const maxS = gCfg.maxSpeed[s.gear]
      * (s.sprint ? gCfg.sprintSpeedMult : 1.0)
      * stamRes.maxSpeedMult;
    const ratio = clamp(1.0 - Math.max(0, s.speed) / Math.max(0.1, maxS), 0, 1);
    const gripTraction = clamp(0.62 + sm.grip * 0.38, 0.55, 1.0);
    const torque = gCfg.torque[s.gear]
      * (s.sprint ? gCfg.sprintTorqueMult : 1.0)
      * stamRes.powerMult
      * throttle
      * gripTraction;
    accel += torque * (0.28 + 0.72 * ratio) * (isDeepWater ? gCfg.deepWaterPowerMult : 1.0);
  }

  // Braking & loose-surface brake skidding
  s.brake = lerp(s.brake, brakeAmt, dt * 14);
  let targetSkid = 0;
  if (brakeAmt > 0.05) {
    if (s.speed > 0.35) {
      const decel = s.grounded ? (gCfg.brakeDecel * (0.45 + sm.grip * 0.55) * brakeAmt) : (gCfg.airBrakeDecel * brakeAmt);
      accel -= decel;
      if (s.grounded && sm.loose && brakeAmt > sm.skidThresh && s.speed > 3.2) {
        targetSkid = clamp(((brakeAmt - sm.skidThresh) / Math.max(0.15, 1 - sm.skidThresh)) * (s.speed / 12), 0, 1);
      }
    } else if (s.grounded && !recovering) {
      s.speed = lerp(s.speed, gCfg.reverseSpeed * brakeAmt, dt * 4.5);
    }
  }
  s.skid = lerp(s.skid, targetSkid, dt * 10);

  // Aero drag
  const cdA = lerp(gCfg.aeroCdA, gCfg.aeroTuckCdA, s.tuck) * (s.sprint ? gCfg.sprintCdAMult : 1.0);
  accel -= cdA * s.speed * Math.abs(s.speed);

  // Rolling resistance by surface
  if (s.grounded) {
    const roll = sm.drag * 9.81 * (isDeepWater ? gCfg.deepWaterDragMult : 1.0);
    if (Math.abs(s.speed) > 0.08) accel -= Math.sign(s.speed) * roll;
    else if (!pedal && brakeAmt < 0.05 && Math.abs(slopeGrade) < 0.025) s.speed *= 0.85;
  }

  s.speed += accel * dt;
  s.speed = clamp(s.speed, gCfg.minSpeedCap, gCfg.maxSpeedCap);

  // Smooth steering ramp-up, return-to-center, grip-aware turning & speed/turn-radius lean
  const steerTarget = recovering ? 0 : rawSteerTarget;
  s.steerInput = updateSteeringInput(s.steerInput, steerTarget, dt, TUNING);
  s.steer = lerp(s.steer, s.steerInput * stCfg.maxVisualAngle, dt * 11);

  const spdFactor = clamp(Math.abs(s.speed) / stCfg.speedFactorRef, stCfg.minSpeedFactor, 1.0);
  const highSpdDamp = 1.0 / (1.0 + Math.abs(s.speed) * stCfg.highSpeedDamp);
  const gripTurn = s.grounded ? clamp(0.68 + sm.grip * 0.32, 0.68, 1.0) : 0.35;
  // Subtle fishtail wobble when skidding on loose surfaces
  const skidSlip = s.skid > 0.05 ? Math.sin(s.distance * 1.8) * s.skid * 0.42 : 0;
  const turnRate = s.steerInput * (s.speed >= -0.1 ? 1 : -1) * stCfg.baseTurnRate * spdFactor * highSpdDamp * gripTurn + skidSlip;
  s.yaw = wrapAngle(s.yaw + turnRate * dt);

  const targetLean = computeTargetLean(s.speed, turnRate, s.steerInput, TUNING);
  s.lean = lerp(s.lean, targetLean, dt * stCfg.leanResponse);

  // Never auto-center free-look while a finger, mouse, or pointer lock is active!
  if (!isDragging() && !isPointerLocked() && !isTouchLooking() && Math.abs(s.speed) > stCfg.lookAutoCenterSpeed) {
    s.lookYaw = lerp(s.lookYaw, 0, dt * stCfg.lookAutoCenterRate);
  }

  // Integrate horizontal position
  const prevX = s.x;
  const prevZ = s.z;
  const nfx = -Math.sin(s.yaw);
  const nfz = -Math.cos(s.yaw);
  s.x += nfx * s.speed * dt;
  s.z += nfz * s.speed * dt;
  if (s.grounded && s.speed > 0.2) s.distance += s.speed * dt;
  const kmh = Math.max(0, s.speed * 3.6);
  if (kmh > s.topSpeed) s.topSpeed = kmh;

  // Obstacle collisions (sliding + angle loss + soft crash + jump clearance), gates & ramps
  const terrainH = Math.max(sampleHeight(s.x, s.z), SEA_LEVEL - 0.55);
  const cx = Math.floor(s.x / CHUNK_SIZE);
  const cz = Math.floor(s.z / CHUNK_SIZE);
  let rampH = -Infinity;

  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ch = chunks.get(chunkKey(cx + dx, cz + dz));
      if (!ch) continue;
      for (const c of ch.colliders) {
        const col = resolveObstacleCollision(
          { x: s.x, z: s.z, y: s.y, groundH: terrainH, dirX: nfx, dirZ: nfz, speed: s.speed },
          c,
          TUNING,
        );
        if (!col.collided) continue;
        s.x = col.x;
        s.z = col.z;
        s.speed = col.speed;
        if (col.hardCrash) {
          s.crashTimer = cCfg.softCrashDuration;
          s.forkVel -= 6.5;
          s.camShake = Math.max(s.camShake, 0.9);
          s.landingDip = Math.max(s.landingDip, 0.85);
          audio.thump(1.0);
          showToast('Hard Knock', 'Recovering…');
        } else if (col.impactSpeed > 2.2) {
          s.forkVel -= clamp(col.impactSpeed * 0.45, 1.0, 4.5);
          s.camShake = Math.max(s.camShake, clamp(col.impactSpeed / 12, 0.15, 0.55));
          audio.thump(clamp(col.impactSpeed / 10, 0.25, 0.7));
        }
      }
      // Trail Gates discovery (persisted across chunk unloads via s.passedGates)
      for (const g of ch.gates) {
        if (!s.passedGates.has(g.id) && Math.hypot(s.x - g.x, s.z - g.z) < 5.2) {
          g.passed = true;
          s.passedGates.add(g.id);
          s.gatesPassed = s.passedGates.size;
          s.stamina = Math.min(1, s.stamina + TUNING.stamina.gateBoost);
          s.speed = Math.min(gCfg.maxSpeedCap - 2, s.speed + 2.4);
          audio.chime();
          showToast(`Trail Gate #${s.gatesPassed}`, 'Stamina Boost!');
        }
      }
      // Stunt jump ramps
      for (const r of ch.ramps) {
        const res = evaluateRamp(r, s.x, s.z, prevX, prevZ, s.y, nfx, nfz, s.speed, s.grounded);
        if (!res.hit) continue;
        if (res.blocked) {
          s.x = res.pushX;
          s.z = res.pushZ;
          if (s.speed > 3.5) {
            s.speed *= 0.45;
            s.forkVel -= 4.5;
            s.camShake = Math.max(s.camShake, 0.45);
            audio.thump(0.65);
          } else {
            s.speed *= 0.2;
          }
        } else {
          rampH = Math.max(rampH, res.height);
          if (res.launch) {
            s.vy = jCfg.rampBaseVy + Math.min(jCfg.rampMaxExtraVy, s.speed * jCfg.rampSpeedVyScale);
            s.grounded = false;
            audio.thump(0.35);
          }
        }
      }
    }
  }

  // Vertical physics + bunny hop + crest launch + landing quality
  const groundH = Math.max(terrainH, rampH);
  if (hopKey && s.grounded && !recovering) {
    s.vy = jCfg.hopVy;
    s.grounded = false;
    s.forkVel -= 2.0;
    audio.thump(0.3);
  }

  if (!s.grounded) {
    s.airTime += dt;
    s.vy -= jCfg.gravity * dt;
    s.y += s.vy * dt;
    if (s.y <= groundH) {
      const land = evaluateLandingQuality(-s.vy, TUNING);
      s.y = groundH;
      s.forkVel -= land.impact * 7.8;
      s.landingDip = Math.max(s.landingDip, land.impact);
      audio.thump(land.impact);
      if (land.quality === 'heavy') {
        s.speed *= jCfg.heavySpeedLoss;
        s.camShake = Math.max(s.camShake, jCfg.heavyShake);
        if (s.airTime > jCfg.minAirForToast) showToast(`${s.airTime.toFixed(2)}s Air Time`, 'Heavy Landing');
      } else if (s.airTime > jCfg.minAirForToast) {
        if (s.airTime > s.bestAir) s.bestAir = s.airTime;
        if (land.quality === 'clean') s.speed = Math.min(gCfg.maxSpeedCap, s.speed * jCfg.cleanSpeedBonus);
        showToast(`${s.airTime.toFixed(2)}s Air Time`, 'Clean Landing!');
      }
      s.vy = 0;
      s.airTime = 0;
      s.grounded = true;
    }
  } else {
    const crest = evaluateCrestLaunch({
      slopeAhead,
      slopeCurrent: slopeGrade,
      speed: s.speed,
      grounded: true,
    }, TUNING);
    if (crest.launch) {
      s.grounded = false;
      s.vy = crest.launchVy;
    } else {
      s.y = lerp(s.y, groundH, clamp(dt * 24, 0, 1));
    }
  }

  // Decay landing dip and transient shake; blend subtle surface roughness shake
  s.landingDip = lerp(s.landingDip, 0, clamp(dt * camCfg.landingDipRecover, 0, 1));
  const speedShake = s.grounded ? clamp(Math.abs(s.speed) / 14, 0, 1) * sm.shake : 0;
  const skidShake = s.skid * 0.25;
  s.camShake = Math.max(s.camShake * Math.exp(-dt * 9.0), speedShake + skidShake);

  // Suspension spring-damper physics
  const bump = s.grounded ? Math.sin(s.x * 1.9 + s.z * 1.3) * sm.vib * clamp(Math.abs(s.speed) / 8, 0, 1) * 0.35 : 0;
  s.forkVel += (-s.forkComp * 58 - s.forkVel * 11 + bump * 12) * dt;
  s.forkComp = clamp(s.forkComp + s.forkVel * dt, -0.09, 0.04);

  // Wheel rotation & cadence-driven pedaling animation
  s.wheelRot = (s.wheelRot + (s.speed / 0.355) * dt) % TAU;
  if (pedal && s.grounded && !recovering) {
    s.pedalPhase += dt * ((s.cadence / 60) * TAU);
  }
  if (s.bellAnim > 0) s.bellAnim = Math.max(0, s.bellAnim - dt * 3.5);

  // Biome change & Landmark discoveries
  const bn = getBiomeName(s.x, s.z, s.y);
  if (bn !== prevBiome) {
    prevBiome = bn;
    s.biome = bn;
    showToast(bn, 'Entering Region');
  }
  for (const lm of LANDMARKS) {
    if (!lm.found && Math.hypot(s.x - lm.x, s.z - lm.z) < 22) {
      lm.found = true;
      audio.chime();
      showToast(lm.name, `Landmark Discovered · ${lm.desc}`);
    }
  }

  const atm = getAtmosphere(s.timeOfDay);
  audio.update(dt, s.speed, ws.surf, s.grounded, pedal && !recovering, s.tuck > 0.4, atm.nightAmt, s.skid);
}
