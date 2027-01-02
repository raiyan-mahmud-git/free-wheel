import { clamp, lerp } from '../core/math.js';
import { TUNING } from './tuning.js';

/**
 * Smooth steering input ramp-up and return-to-center (works for digital keyboard and analog gamepad).
 */
export function updateSteeringInput(current, target, dt, tuning = TUNING) {
  const st = tuning.steering;
  const returning = Math.abs(target) < Math.abs(current) || Math.sign(target) !== Math.sign(current);
  const rate = returning ? st.inputReturn : st.inputRampUp;
  const step = rate * dt;
  if (target > current) return Math.min(target, current + step);
  if (target < current) return Math.max(target, current - step);
  return target;
}

/**
 * Target banking lean derived from speed and instantaneous turn rate (v * omega / g).
 */
export function computeTargetLean(speed, turnRate, steerIn, tuning = TUNING) {
  const st = tuning.steering;
  const lateralG = (Math.abs(speed) * Math.abs(turnRate)) / Math.max(1, st.leanGravity);
  const balanceLean = Math.atan(lateralG) * Math.sign(turnRate);
  const counterBias = steerIn * clamp(Math.abs(speed) / 10, 0, 1) * st.counterSteerLean * 0.18;
  return clamp(-(balanceLean + counterBias), -st.maxLean, st.maxLean);
}

/**
 * Automatic gear selection with hysteresis and cooldown so gears never flicker on a constant slope.
 */
export function selectAutoGear(currentGear, speed, slopeGrade, cooldown, dt, tuning = TUNING) {
  const gCfg = tuning.gears;
  const nextCooldown = Math.max(0, cooldown - dt);
  if (nextCooldown > 0) {
    return { gear: currentGear, cooldown: nextCooldown, shifted: false };
  }

  const absS = Math.max(0, speed);
  let target = currentGear;

  // Slope penalty (climbing prefers lower gears)
  const effectiveUp = (g) => {
    let thresh = gCfg.maxSpeed[g] * gCfg.shiftUpRatio;
    if (slopeGrade > gCfg.climbDownGrade2) thresh *= 1.38;
    else if (slopeGrade > gCfg.climbDownGrade1) thresh *= 1.18;
    return thresh;
  };
  const effectiveDown = (g) => {
    if (g <= 1) return -Infinity;
    let thresh = gCfg.maxSpeed[g - 1] * gCfg.shiftDownRatio;
    if (slopeGrade > gCfg.climbDownGrade2) thresh *= 1.30;
    else if (slopeGrade > gCfg.climbDownGrade1) thresh *= 1.14;
    return thresh;
  };

  if (currentGear < 8 && absS > effectiveUp(currentGear) + gCfg.climbHysteresis * 8) {
    target = currentGear + 1;
  } else if (currentGear > 1 && absS < effectiveDown(currentGear)) {
    target = currentGear - 1;
  }

  // Immediate multi-gear safety drop only if badly bogged down on a steep climb
  if (slopeGrade > gCfg.climbDownGrade2 && absS < gCfg.maxSpeed[currentGear] * 0.42 && currentGear > 2) {
    target = Math.max(1, currentGear - 2);
  }

  if (target !== currentGear) {
    return { gear: target, cooldown: gCfg.shiftCooldown, shifted: true };
  }
  return { gear: currentGear, cooldown: 0, shifted: false };
}

/**
 * Computes realistic pedaling cadence in RPM based on speed and selected gear.
 */
export function computeCadence(speed, gear, pedaling, grounded, tuning = TUNING) {
  if (!pedaling || !grounded) return 0;
  const gCfg = tuning.gears;
  const maxS = gCfg.maxSpeed[gear] || gCfg.maxSpeed[3];
  const ratio = clamp(Math.max(0, speed) / Math.max(0.1, maxS), 0, 1.45);
  return clamp(gCfg.minCadence + ratio * (gCfg.sweetSpotCadence - gCfg.minCadence), 0, gCfg.maxCadence);
}

/**
 * Updates stamina [0, 1] for sprinting, climbing, cruising, coasting, and drafting.
 * Empty bar slows pedaling but never stops the rider.
 */
export function updateStamina(stamina, opts, tuning = TUNING) {
  const sCfg = tuning.stamina;
  const { dt, pedal, wantSprint, tuck, slopeGrade, speed, grounded } = opts;

  const isClimbing = pedal && grounded && slopeGrade > sCfg.climbGradeStart;
  const drafting = !wantSprint && speed > sCfg.draftMinSpeed && (tuck > 0.35 || !pedal);

  // Only allow starting/continuing sprint above sprintResumeMin
  const canSprint = pedal && wantSprint && stamina > (opts.wasSprinting ? 0.01 : sCfg.sprintResumeMin);
  let next = stamina;

  if (canSprint) {
    next -= dt * sCfg.sprintDrain;
  } else if (drafting) {
    next += dt * sCfg.draftRecover;
  } else if (!pedal) {
    next += dt * sCfg.coastRecover;
  } else if (!isClimbing) {
    next += dt * sCfg.pedalRecover;
  }

  if (isClimbing) {
    next -= dt * (slopeGrade - sCfg.climbGradeStart) * sCfg.climbDrain * 4.0;
  }

  next = clamp(next, 0, 1);
  const exhausted = next <= 0.001;
  return {
    stamina: next,
    sprinting: canSprint && !exhausted,
    drafting,
    exhausted,
    powerMult: exhausted ? sCfg.exhaustedPowerMult : 1.0,
    maxSpeedMult: exhausted ? sCfg.exhaustedMaxSpeedMult : 1.0,
  };
}

/**
 * Evaluates natural crest launch using slope change (convex crest drop) and speed.
 */
export function evaluateCrestLaunch({ slopeAhead, slopeCurrent, speed, grounded }, tuning = TUNING) {
  const jCfg = tuning.jumps;
  if (!grounded || speed < jCfg.crestMinSpeed) {
    return { launch: false, launchVy: 0 };
  }
  const slopeDrop = slopeCurrent - slopeAhead;
  if (slopeDrop > jCfg.crestSlopeDrop) {
    const rawVy = speed * (slopeDrop * 1.45 + Math.max(0, slopeCurrent) * 0.5) * jCfg.crestLaunchScale;
    const launchVy = clamp(rawVy, 1.4, jCfg.crestMaxVy);
    return { launch: true, launchVy };
  }
  return { launch: false, launchVy: 0 };
}

/**
 * Classifies landing quality based on downward impact velocity.
 */
export function evaluateLandingQuality(downwardVy, tuning = TUNING) {
  const jCfg = tuning.jumps;
  const impactSpeed = Math.max(0, downwardVy);
  const impact = clamp(impactSpeed / jCfg.heavyLandVy, 0.15, 1.0);
  if (impactSpeed >= jCfg.heavyLandVy) return { quality: 'heavy', impact };
  if (impactSpeed <= jCfg.cleanLandVy) return { quality: 'clean', impact };
  return { quality: 'normal', impact };
}

/**
 * Resolves obstacle collision with jump clearance, tangential sliding,
 * angle-based speed loss, and soft-crash detection for hard head-on hits.
 */
export function resolveObstacleCollision(
  { x, z, y, groundH, dirX, dirZ, speed },
  collider,
  tuning = TUNING,
) {
  const cCfg = tuning.collisions;
  const rx = x - collider.x;
  const rz = z - collider.z;
  const d2 = rx * rx + rz * rz;
  const minR = collider.r + cCfg.riderRadius;

  if (d2 >= minR * minR || d2 <= 1e-8) {
    return { collided: false, x, z, speed, hardCrash: false, impactSpeed: 0 };
  }

  // Ignore obstacles the rider clearly jumped over
  const airClear = y - groundH;
  const isLowObstacle = collider.r < 1.8;
  if (isLowObstacle && airClear > cCfg.clearHeightAboveGround) {
    return { collided: false, x, z, speed, hardCrash: false, impactSpeed: 0 };
  }

  const d = Math.sqrt(d2);
  const nx = rx / d;
  const nz = rz / d;

  // Push outside radius
  let outX = collider.x + nx * minR;
  let outZ = collider.z + nz * minR;

  // How head-on is the impact? 0 = pure graze, 1 = straight into center
  const intoNormal = -(dirX * nx + dirZ * nz);
  const headOn = clamp(intoNormal, 0, 1);

  let outSpeed = speed;
  let hardCrash = false;
  let impactSpeed = 0;

  if (headOn > 0.02 && speed > 0) {
    impactSpeed = speed * headOn;
    // Slide along obstacle tangent proportional to glancing component
    const tx = dirX + nx * headOn;
    const tz = dirZ + nz * headOn;
    const tLen = Math.hypot(tx, tz);
    if (tLen > 0.05 && headOn < 0.85) {
      const slideDist = speed * (1 - headOn) * 0.016 * (1 - cCfg.slideFriction);
      outX += (tx / tLen) * slideDist;
      outZ += (tz / tLen) * slideDist;
    }

    const keep = lerp(cCfg.glancingSpeedKeep, cCfg.headOnSpeedKeep, headOn);
    outSpeed = speed * keep;

    if (impactSpeed >= cCfg.hardImpactSpeed) {
      hardCrash = true;
      outSpeed = speed * cCfg.softCrashSpeedMult;
    }
  } else {
    outSpeed = speed * 0.92;
  }

  return { collided: true, x: outX, z: outZ, speed: outSpeed, hardCrash, impactSpeed, headOn };
}

/**
 * Helper to apply reduced-motion flag cleanly to head bob and camera shake.
 */
export function applyMotionPreference(bobAmp, shakeAmt, reducedMotion) {
  if (reducedMotion) return { bobAmp: 0, shakeAmt: 0 };
  return { bobAmp, shakeAmt };
}
