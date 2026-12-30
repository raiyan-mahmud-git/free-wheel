import { clamp } from '../core/math.js';

// Matches PROP_MESH.ramp in src/render/props.js:
//   low box:  z in [1.1, 2.9],  top y = 0.24
//   mid box:  z in [-0.1, 1.5], top y = 0.68
//   high box: z in [-1.4, 0.0], top y = 1.20
//   lip trim: z in [-1.46,-1.24], top y = 1.24
// Width is 3.2 (half-width 1.6). Ride-up direction is local -Z (+2.9 -> -1.4).
export const RAMP_SPEC = {
  hw: 1.6,
  zFront: 2.9,
  zBack: -1.4,
  height: 1.24,
  lipStart: -0.95,
  bodyRadius: 0.56,
};

function toRampLocal(r, wx, wz) {
  const rx = wx - r.x;
  const rz = wz - r.z;
  const cy = Math.cos(r.yaw || 0);
  const sy = Math.sin(r.yaw || 0);
  return {
    lx: rx * cy + rz * sy,
    lz: -rx * sy + rz * cy,
  };
}

function toWorldDelta(r, dlx, dlz) {
  const cy = Math.cos(r.yaw || 0);
  const sy = Math.sin(r.yaw || 0);
  return {
    dx: dlx * cy - dlz * sy,
    dz: dlx * sy + dlz * cy,
  };
}

export function getRampSurfaceY(r, lz) {
  const progress = clamp((RAMP_SPEC.zFront - lz) / (RAMP_SPEC.zFront - RAMP_SPEC.zBack), 0, 1);
  return r.y + progress * RAMP_SPEC.height;
}

/**
 * Pure ramp interaction check matching PROP_MESH.ramp and instVS yaw rotation.
 * Returns { hit, height, launch, blocked, pushX, pushZ }.
 */
export function evaluateRamp(r, x, z, prevX, prevZ, y, dirX, dirZ, speed, grounded) {
  const { hw, zFront, zBack, height, lipStart, bodyRadius } = RAMP_SPEC;
  const cur = toRampLocal(r, x, z);
  const prev = toRampLocal(r, prevX, prevZ);

  const insideX = Math.abs(cur.lx) <= hw;
  const insideZ = cur.lz >= zBack && cur.lz <= zFront;

  // Check back wall and steep side walls when colliding horizontally from outside
  if (insideX && cur.lz >= zBack - bodyRadius && cur.lz <= zBack + 0.55) {
    const cameFromBack = prev.lz < zBack + 0.1;
    const belowLip = y < r.y + height - 0.25;
    if (cameFromBack && belowLip) {
      const push = toWorldDelta(r, cur.lx, zBack - bodyRadius);
      return {
        hit: true,
        height: -Infinity,
        launch: false,
        blocked: true,
        pushX: r.x + push.dx,
        pushZ: r.z + push.dz,
      };
    }
  }

  if (!insideX || !insideZ) {
    return { hit: false, height: -Infinity, launch: false, blocked: false, pushX: x, pushZ: z };
  }

  const surfY = getRampSurfaceY(r, cur.lz);

  // Side collision if rider approaches horizontally from either side below the ramp deck
  const cameFromSide = Math.abs(prev.lx) > hw - 0.05 && prev.lz >= zBack && prev.lz <= zFront;
  if (cameFromSide && y < surfY - 0.35) {
    const sideSign = prev.lx >= 0 ? 1 : -1;
    const push = toWorldDelta(r, sideSign * (hw + bodyRadius), cur.lz);
    return {
      hit: true,
      height: -Infinity,
      launch: false,
      blocked: true,
      pushX: r.x + push.dx,
      pushZ: r.z + push.dz,
    };
  }

  // Direction of travel in ramp-local frame (ride-up is local -Z)
  const cy = Math.cos(r.yaw || 0);
  const sy = Math.sin(r.yaw || 0);
  const lfz = -dirX * sy + dirZ * cy;

  const movingUpRamp = speed > 5.0 && lfz < -0.5 && cur.lz < prev.lz - 1e-4;
  const atLip = cur.lz <= lipStart;
  const launch = !!(grounded && movingUpRamp && atLip);

  return { hit: true, height: surfY, launch, blocked: false, pushX: x, pushZ: z };
}
