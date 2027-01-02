import { SURF } from '../world/terrain.js';

// Single source of truth for all riding-feel, physics, and camera tuning numbers.
// Every value can be adjusted live in the Tuning debug panel (F4) without reloading.
export function createDefaultTuning() {
  return {
    steering: {
      inputRampUp: 6.5,       // how quickly steering reaches full lock (1/s)
      inputReturn: 9.0,       // how quickly steering returns to center (1/s)
      maxVisualAngle: 0.36,   // handlebar visual turn angle (rad)
      baseTurnRate: 2.15,     // base yaw rate at low-mid speed (rad/s)
      minSpeedFactor: 0.30,   // nimble turn factor at walking speed
      speedFactorRef: 3.2,    // speed (m/s) where turn factor reaches 1.0
      highSpeedDamp: 0.085,   // twitch reduction per m/s (stronger at 60+ km/h)
      maxLean: 0.36,          // max banking lean angle (rad)
      leanResponse: 7.5,      // banking interpolation rate (1/s)
      leanGravity: 9.81,      // gravity used for turn-radius balance lean
      counterSteerLean: 0.25, // subtle lean boost on initial turn-in
      lookAutoCenterSpeed: 4.0,
      lookAutoCenterRate: 0.85,
    },
    gears: {
      maxSpeed: [0, 4.6, 6.2, 8.0, 9.8, 11.8, 13.9, 16.0, 18.6], // m/s sweet spot
      torque:   [0, 11.5, 9.8, 8.2, 7.0, 6.0, 5.1, 4.4, 3.8],
      shiftUpRatio: 0.80,     // shift up when speed > gearMax * ratio
      shiftDownRatio: 0.56,   // shift down when speed < prevGearMax * ratio (hysteresis)
      shiftCooldown: 0.55,    // seconds between automatic shifts (prevents flicker)
      climbDownGrade1: 0.07,  // slope grade threshold for -1 gear
      climbDownGrade2: 0.13,  // slope grade threshold for -2 gears
      climbHysteresis: 0.015, // extra slack before upshifting back on a slope
      sweetSpotCadence: 86,   // RPM at gear sweet spot
      minCadence: 32,
      maxCadence: 118,
      gravityScale: 0.92,
      brakeDecel: 14.5,
      airBrakeDecel: 1.5,
      reverseSpeed: -2.4,
      aeroCdA: 0.0155,
      aeroTuckCdA: 0.0092,
      sprintCdAMult: 1.12,
      sprintSpeedMult: 1.24,
      sprintTorqueMult: 1.42,
      maxSpeedCap: 32.0,
      minSpeedCap: -3.2,
      deepWaterDepth: 0.8,
      deepWaterPowerMult: 0.35,
      deepWaterDragMult: 2.6,
    },
    stamina: {
      sprintDrain: 0.22,        // drain/s while sprinting
      climbDrain: 0.11,         // extra drain/s per 100% grade above climbGradeStart
      climbGradeStart: 0.045,   // grade above which climbing costs energy
      pedalRecover: 0.055,      // slow recovery while cruising on flat
      coastRecover: 0.16,       // fast recovery while coasting
      draftRecover: 0.22,       // fast recovery while drafting / aero tuck at speed
      draftMinSpeed: 9.0,       // m/s required for slipstream / tuck recovery boost
      sprintResumeMin: 0.08,    // stamina required to start/continue sprint
      exhaustedPowerMult: 0.52, // empty bar slows pedaling but never stops you
      exhaustedMaxSpeedMult: 0.72,
      gateBoost: 0.45,
    },
    surfaces: {
      [SURF.ASPHALT]: { drag: 0.0048, grip: 1.00, vib: 0.03, shake: 0.00, loose: false, skidThresh: 0.95 },
      [SURF.BRIDGE]:  { drag: 0.0072, grip: 0.86, vib: 0.14, shake: 0.05, loose: false, skidThresh: 0.85 },
      [SURF.GRAVEL]:  { drag: 0.0135, grip: 0.72, vib: 0.22, shake: 0.11, loose: true,  skidThresh: 0.55 },
      [SURF.GRASS]:   { drag: 0.0340, grip: 0.64, vib: 0.27, shake: 0.14, loose: true,  skidThresh: 0.50 },
      [SURF.ROCK]:    { drag: 0.0240, grip: 0.76, vib: 0.36, shake: 0.20, loose: false, skidThresh: 0.70 },
      [SURF.SAND]:    { drag: 0.0540, grip: 0.50, vib: 0.18, shake: 0.10, loose: true,  skidThresh: 0.38 },
      [SURF.SNOW]:    { drag: 0.0420, grip: 0.44, vib: 0.12, shake: 0.08, loose: true,  skidThresh: 0.34 },
      [SURF.WATER]:   { drag: 0.1180, grip: 0.56, vib: 0.16, shake: 0.12, loose: true,  skidThresh: 0.45 },
    },
    jumps: {
      hopVy: 4.75,
      gravity: 14.5,
      crestSlopeDrop: 0.055,  // convex slope drop (prev - ahead) triggering launch
      crestMinSpeed: 7.5,     // m/s needed to catch natural air off crests
      crestLaunchScale: 0.52, // converts speed * slope drop into upward vy
      crestMaxVy: 5.5,
      rampBaseVy: 3.2,
      rampSpeedVyScale: 0.35,
      rampMaxExtraVy: 6.5,
      cleanLandVy: 6.5,       // below this downward speed = clean landing
      heavyLandVy: 10.5,      // above this downward speed = heavy landing
      heavySpeedLoss: 0.84,   // speed multiplier on heavy landing
      heavyShake: 0.55,
      cleanSpeedBonus: 1.03,
      minAirForToast: 0.45,
    },
    collisions: {
      riderRadius: 0.55,
      clearHeightAboveGround: 0.85, // jump cleanly over low obstacles/boulders
      hardImpactSpeed: 10.5,        // m/s head-on component triggering soft crash
      softCrashDuration: 0.85,      // quick recovery time (s)
      softCrashSpeedMult: 0.25,
      glancingSpeedKeep: 0.90,      // keep most speed when brushing past at shallow angle
      headOnSpeedKeep: 0.28,        // lose most speed on straight-on hit
      slideFriction: 0.12,
    },
    camera: {
      baseFov: 62,
      speedFovMax: 16,
      tuckFov: 5,
      titleFov: 56,
      fovRefSpeed: 24,
      eyeHeight: 1.56,
      tuckEyeHeight: 1.32,
      headBobCruise: 0.020,
      headBobSprint: 0.048,
      headRollLean: 0.72,
      headRollSprint: 0.024,
      headRollCruise: 0.008,
      shakeScale: 0.045,
      landingDipScale: 0.14,
      landingDipRecover: 7.5,
      chaseDistance: 4.3,
      chaseHeight: 1.95,
      chaseLookAhead: 3.5,
      chaseSmooth: 10.0,
    },
  };
}

export const TUNING = createDefaultTuning();

export function resetTuning() {
  const fresh = createDefaultTuning();
  for (const section of Object.keys(fresh)) {
    const src = fresh[section];
    const dst = TUNING[section];
    for (const key of Object.keys(src)) {
      if (Array.isArray(src[key])) {
        dst[key] = src[key].slice();
      } else if (src[key] && typeof src[key] === 'object') {
        dst[key] = { ...src[key] };
      } else {
        dst[key] = src[key];
      }
    }
  }
  return TUNING;
}

export const TUNING_SLIDERS = [
  { group: 'Steering', section: 'steering', key: 'inputRampUp', label: 'Ramp Up', min: 2, max: 16, step: 0.5 },
  { group: 'Steering', section: 'steering', key: 'inputReturn', label: 'Center Return', min: 2, max: 18, step: 0.5 },
  { group: 'Steering', section: 'steering', key: 'baseTurnRate', label: 'Turn Rate', min: 0.8, max: 4.0, step: 0.05 },
  { group: 'Steering', section: 'steering', key: 'highSpeedDamp', label: 'Speed Damp', min: 0.02, max: 0.20, step: 0.005 },
  { group: 'Steering', section: 'steering', key: 'maxLean', label: 'Max Lean', min: 0.12, max: 0.55, step: 0.01 },
  { group: 'Gears & Aero', section: 'gears', key: 'shiftCooldown', label: 'Shift Cooldown (s)', min: 0.1, max: 1.5, step: 0.05 },
  { group: 'Gears & Aero', section: 'gears', key: 'aeroCdA', label: 'Aero Drag', min: 0.008, max: 0.028, step: 0.0005 },
  { group: 'Gears & Aero', section: 'gears', key: 'brakeDecel', label: 'Brake Power', min: 6, max: 24, step: 0.5 },
  { group: 'Stamina', section: 'stamina', key: 'sprintDrain', label: 'Sprint Drain', min: 0.05, max: 0.5, step: 0.01 },
  { group: 'Stamina', section: 'stamina', key: 'climbDrain', label: 'Climb Drain', min: 0.0, max: 0.4, step: 0.01 },
  { group: 'Stamina', section: 'stamina', key: 'exhaustedPowerMult', label: 'Empty Power', min: 0.25, max: 0.9, step: 0.02 },
  { group: 'Jumps & Hits', section: 'jumps', key: 'hopVy', label: 'Hop Impulse', min: 2.5, max: 8.0, step: 0.1 },
  { group: 'Jumps & Hits', section: 'jumps', key: 'gravity', label: 'Gravity', min: 8, max: 24, step: 0.5 },
  { group: 'Jumps & Hits', section: 'jumps', key: 'crestSlopeDrop', label: 'Crest Launch', min: 0.02, max: 0.14, step: 0.005 },
  { group: 'Jumps & Hits', section: 'collisions', key: 'hardImpactSpeed', label: 'Crash Speed', min: 5, max: 22, step: 0.5 },
  { group: 'Camera', section: 'camera', key: 'speedFovMax', label: 'Speed FOV', min: 0, max: 28, step: 1 },
  { group: 'Camera', section: 'camera', key: 'chaseDistance', label: 'Chase Dist', min: 2.6, max: 7.5, step: 0.1 },
  { group: 'Camera', section: 'camera', key: 'chaseHeight', label: 'Chase Height', min: 1.0, max: 4.0, step: 0.1 },
];
