import { mod, fbm2 } from '../core/math.js';

export const ROAD_PERIOD = 360.0;
export const TRAIL_PERIOD = 180.0;
export const ROAD_HALF = 4.4;
export const ROAD_SHOULDER = 13.5;
export const TRAIL_HALF = 2.4;
export const TRAIL_SHOULDER = 8.0;

// Pre-compute noise warp offsets at origin so spawn (0,0) lies precisely on a paved road
const WARP_X0 = fbm2(0, 0, 3) * 86;
const WARP_Z0 = fbm2(37.1, -19.4, 3) * 86;
const TWARP_X0 = fbm2(11.3, 41.7, 2) * 52;
const TWARP_Z0 = fbm2(-23.8, 17.2, 2) * 52;

export function getRoadCoords(x, z) {
  const wx = x + fbm2(x * 0.0021, z * 0.0021, 3) * 86 - WARP_X0;
  const wz = z + fbm2(x * 0.0021 + 37.1, z * 0.0021 - 19.4, 3) * 86 - WARP_Z0;
  const gx = mod(wx + ROAD_PERIOD * 0.5, ROAD_PERIOD) - ROAD_PERIOD * 0.5;
  const gz = mod(wz + ROAD_PERIOD * 0.5, ROAD_PERIOD) - ROAD_PERIOD * 0.5;
  const dRoad = Math.min(Math.abs(gx), Math.abs(gz));

  // Diagonal organic gravel trails
  const rx = x * 0.7071 - z * 0.7071;
  const rz = x * 0.7071 + z * 0.7071;
  const twx = rx + fbm2(x * 0.0038 + 11.3, z * 0.0038 + 41.7, 2) * 52 - TWARP_X0;
  const twz = rz + fbm2(x * 0.0038 - 23.8, z * 0.0038 + 17.2, 2) * 52 - TWARP_Z0;
  const tgx = mod(twx + TRAIL_PERIOD * 0.5, TRAIL_PERIOD) - TRAIL_PERIOD * 0.5;
  const tgz = mod(twz + TRAIL_PERIOD * 0.5, TRAIL_PERIOD) - TRAIL_PERIOD * 0.5;
  const dTrail = Math.min(Math.abs(tgx), Math.abs(tgz));

  return { dRoad, dTrail, gx, gz, tgx, tgz, wx, wz, twx, twz, isNS: Math.abs(gx) < Math.abs(gz) };
}

// Helper to find closest paved road coordinate via short gradient step
export function findNearestRoad(x, z) {
  let bx = x, bz = z, bd = getRoadCoords(x, z).dRoad;
  if (bd < 2.5) return { x, z };
  const step = 3.0;
  for (let i = 0; i < 42; i++) {
    const d0 = getRoadCoords(bx, bz).dRoad;
    if (d0 < 1.2) break;
    const dx = getRoadCoords(bx + step, bz).dRoad - getRoadCoords(bx - step, bz).dRoad;
    const dz = getRoadCoords(bx, bz + step).dRoad - getRoadCoords(bx, bz - step).dRoad;
    const len = Math.hypot(dx, dz) || 1;
    bx -= (dx / len) * Math.min(d0 * 0.75, 5.5);
    bz -= (dz / len) * Math.min(d0 * 0.75, 5.5);
  }
  return { x: bx, z: bz };
}
