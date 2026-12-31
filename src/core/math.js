export const PI = Math.PI;
export const TAU = PI * 2;
export const DEG = PI / 180;

export const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mod = (n, m) => ((n % m) + m) % m;
export const wrapAngle = a => {
  let r = (a + PI) % TAU;
  if (r < 0) r += TAU;
  return r - PI;
};

export function mulberry32(a) {
  return function() {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fast deterministic integer hash -> [0, 1)
export function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Smooth 2D value noise with cubic Hermite fade
export function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (noise2(x * freq, z * freq) * 2 - 1);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

// Module-level scratch matrices so Mat4 ops avoid per-frame allocations
const _matTmp = new Float32Array(16);
const _matRot = new Float32Array(16);

// Minimal fast Mat4 utilities (column-major Float32Array)
export const Mat4 = {
  create() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); },
  identity(out) {
    out.fill(0); out[0] = out[5] = out[10] = out[15] = 1; return out;
  },
  perspective(out, fovy, aspect, near, far) {
    const f = 1.0 / Math.tan(fovy * 0.5);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = (2 * far * near) * nf;
    return out;
  },
  lookAt(out, eye, center, up) {
    let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  },
  multiply(out, a, b) {
    const o = _matTmp;
    for (let c = 0; c < 4; c++) {
      const c4 = c * 4;
      const b0 = b[c4], b1 = b[c4 + 1], b2 = b[c4 + 2], b3 = b[c4 + 3];
      for (let r = 0; r < 4; r++) {
        o[c4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
      }
    }
    out.set(o);
    return out;
  },
  translate(out, a, x, y, z) {
    if (out !== a) out.set(a);
    out[12] = a[0]*x + a[4]*y + a[8]*z + a[12];
    out[13] = a[1]*x + a[5]*y + a[9]*z + a[13];
    out[14] = a[2]*x + a[6]*y + a[10]*z + a[14];
    out[15] = a[3]*x + a[7]*y + a[11]*z + a[15];
    return out;
  },
  rotateX(out, a, rad) {
    const s = Math.sin(rad), c = Math.cos(rad);
    const b = _matRot;
    b[0] = 1; b[1] = 0; b[2] = 0; b[3] = 0;
    b[4] = 0; b[5] = c; b[6] = s; b[7] = 0;
    b[8] = 0; b[9] = -s; b[10] = c; b[11] = 0;
    b[12] = 0; b[13] = 0; b[14] = 0; b[15] = 1;
    return Mat4.multiply(out, a, b);
  },
  rotateY(out, a, rad) {
    const s = Math.sin(rad), c = Math.cos(rad);
    const b = _matRot;
    b[0] = c; b[1] = 0; b[2] = -s; b[3] = 0;
    b[4] = 0; b[5] = 1; b[6] = 0; b[7] = 0;
    b[8] = s; b[9] = 0; b[10] = c; b[11] = 0;
    b[12] = 0; b[13] = 0; b[14] = 0; b[15] = 1;
    return Mat4.multiply(out, a, b);
  },
  rotateZ(out, a, rad) {
    const s = Math.sin(rad), c = Math.cos(rad);
    const b = _matRot;
    b[0] = c; b[1] = s; b[2] = 0; b[3] = 0;
    b[4] = -s; b[5] = c; b[6] = 0; b[7] = 0;
    b[8] = 0; b[9] = 0; b[10] = 1; b[11] = 0;
    b[12] = 0; b[13] = 0; b[14] = 0; b[15] = 1;
    return Mat4.multiply(out, a, b);
  }
};
