import { TAU, lerp, wrapAngle } from './math.js';
import { SURF, sampleHeight } from '../world/terrain.js';

export const TIME_PRESETS = [
  { name: 'Morning',  t: 0.34 },
  { name: 'Midday',   t: 0.50 },
  { name: 'Golden',   t: 0.70 },
  { name: 'Sunset',   t: 0.77 },
  { name: 'Night',    t: 0.93 },
  { name: 'Dawn',     t: 0.25 },
];
export const timeState = { presetIdx: 0 };

export const state = {
  started: false,
  x: 0,
  z: -16,
  y: sampleHeight(0, -16),
  vx: 0,
  vy: 0,
  vz: 0,
  speed: 0,
  yaw: 0,           // 0 faces -Z
  steerInput: 0,    // smoothed steering input [-1, 1]
  steer: 0,         // visual handlebar angle
  lean: 0,          // banking roll angle
  lookYaw: 0,       // free-look offset
  lookPitch: -0.05, // slight natural forward-downward horizon glance
  grounded: true,
  airTime: 0,
  bestAir: 0,
  gear: 3,
  autoGear: true,
  shiftCooldown: 0,
  cadence: 0,       // pedaling RPM
  stamina: 1.0,
  exhausted: false,
  drafting: false,
  tuck: 0,
  sprint: false,
  brake: 0,
  skid: 0,          // brake skid intensity on loose surfaces [0, 1]
  crashTimer: 0,    // quick soft-crash recovery timer (s)
  landingDip: 0,    // camera dip on landings
  camShake: 0,      // transient shake from impacts/skids/rough terrain
  wheelRot: 0,
  pedalPhase: 0,
  forkComp: 0,
  forkVel: 0,
  bellAnim: 0,
  slope: 0,
  surface: SURF.ASPHALT,
  biome: 'Emerald Valley',
  distance: 0,
  topSpeed: 0,
  gatesPassed: 0,
  passedGates: new Set(),
  lightOn: false,
  timeOfDay: 0.34,
  autoCycleTime: false,
  cameraMode: 'fp', // 'fp' or 'chase'
  reducedMotion: false,
  mapOpen: false,
  helpOpen: false,
  tuningOpen: false,
  pointerLocked: false,
};

// Snapshot of the previous fixed physics step for smooth rendering on any refresh rate
export const prevState = {
  x: state.x,
  y: state.y,
  z: state.z,
  speed: state.speed,
  yaw: state.yaw,
  steer: state.steer,
  lean: state.lean,
  lookYaw: state.lookYaw,
  lookPitch: state.lookPitch,
  tuck: state.tuck,
  forkComp: state.forkComp,
  brake: state.brake,
  landingDip: state.landingDip,
  camShake: state.camShake,
  crashTimer: state.crashTimer,
  wheelRot: state.wheelRot,
  pedalPhase: state.pedalPhase,
};

export function capturePrevState(s = state, out = prevState) {
  out.x = s.x;
  out.y = s.y;
  out.z = s.z;
  out.speed = s.speed;
  out.yaw = s.yaw;
  out.steer = s.steer;
  out.lean = s.lean;
  out.lookYaw = s.lookYaw;
  out.lookPitch = s.lookPitch;
  out.tuck = s.tuck;
  out.forkComp = s.forkComp;
  out.brake = s.brake;
  out.landingDip = s.landingDip;
  out.camShake = s.camShake;
  out.crashTimer = s.crashTimer;
  out.wheelRot = s.wheelRot;
  out.pedalPhase = s.pedalPhase;
  return out;
}

export function interpolatePose(prev, curr, alpha, out) {
  const t = alpha < 0 ? 0 : (alpha > 1 ? 1 : alpha);
  out.x = lerp(prev.x, curr.x, t);
  out.y = lerp(prev.y, curr.y, t);
  out.z = lerp(prev.z, curr.z, t);
  out.speed = lerp(prev.speed, curr.speed, t);
  out.yaw = wrapAngle(prev.yaw + wrapAngle(curr.yaw - prev.yaw) * t);
  out.steer = lerp(prev.steer, curr.steer, t);
  out.lean = lerp(prev.lean, curr.lean, t);
  out.lookYaw = lerp(prev.lookYaw, curr.lookYaw, t);
  out.lookPitch = lerp(prev.lookPitch, curr.lookPitch, t);
  out.tuck = lerp(prev.tuck, curr.tuck, t);
  out.forkComp = lerp(prev.forkComp, curr.forkComp, t);
  out.brake = lerp(prev.brake, curr.brake, t);
  out.landingDip = lerp(prev.landingDip, curr.landingDip, t);
  out.camShake = lerp(prev.camShake, curr.camShake, t);
  out.crashTimer = lerp(prev.crashTimer, curr.crashTimer, t);
  const dWheel = ((curr.wheelRot - prev.wheelRot + Math.PI) % TAU + TAU) % TAU - Math.PI;
  out.wheelRot = prev.wheelRot + dWheel * t;
  out.pedalPhase = lerp(prev.pedalPhase, curr.pedalPhase, t);
  return out;
}
