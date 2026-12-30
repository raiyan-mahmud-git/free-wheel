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
  steer: 0,         // visual handlebar angle
  lean: 0,          // banking roll angle
  lookYaw: 0,       // free-look offset
  lookPitch: -0.05, // slight natural forward-downward horizon glance
  grounded: true,
  airTime: 0,
  bestAir: 0,
  gear: 3,
  autoGear: true,
  stamina: 1.0,
  tuck: 0,
  sprint: false,
  brake: 0,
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
  mapOpen: false,
  helpOpen: false,
  pointerLocked: false,
};
