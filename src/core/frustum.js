// Gribb-Hartmann frustum plane extraction & AABB culling (zero allocations).
// Planes are stored in a flat Float32Array(24): 6 planes x (nx, ny, nz, d),
// where inside satisfies: nx*x + ny*y + nz*z + d >= 0.

export function extractFrustumPlanes(m, out) {
  // Left:   row3 + row0
  let nx = m[3] + m[0];
  let ny = m[7] + m[4];
  let nz = m[11] + m[8];
  let d = m[15] + m[12];
  let inv = 1 / (Math.hypot(nx, ny, nz) || 1);
  out[0] = nx * inv; out[1] = ny * inv; out[2] = nz * inv; out[3] = d * inv;

  // Right:  row3 - row0
  nx = m[3] - m[0];
  ny = m[7] - m[4];
  nz = m[11] - m[8];
  d = m[15] - m[12];
  inv = 1 / (Math.hypot(nx, ny, nz) || 1);
  out[4] = nx * inv; out[5] = ny * inv; out[6] = nz * inv; out[7] = d * inv;

  // Bottom: row3 + row1
  nx = m[3] + m[1];
  ny = m[7] + m[5];
  nz = m[11] + m[9];
  d = m[15] + m[13];
  inv = 1 / (Math.hypot(nx, ny, nz) || 1);
  out[8] = nx * inv; out[9] = ny * inv; out[10] = nz * inv; out[11] = d * inv;

  // Top:    row3 - row1
  nx = m[3] - m[1];
  ny = m[7] - m[5];
  nz = m[11] - m[9];
  d = m[15] - m[13];
  inv = 1 / (Math.hypot(nx, ny, nz) || 1);
  out[12] = nx * inv; out[13] = ny * inv; out[14] = nz * inv; out[15] = d * inv;

  // Near:   row3 + row2
  nx = m[3] + m[2];
  ny = m[7] + m[6];
  nz = m[11] + m[10];
  d = m[15] + m[14];
  inv = 1 / (Math.hypot(nx, ny, nz) || 1);
  out[16] = nx * inv; out[17] = ny * inv; out[18] = nz * inv; out[19] = d * inv;

  // Far:    row3 - row2
  nx = m[3] - m[2];
  ny = m[7] - m[6];
  nz = m[11] - m[10];
  d = m[15] - m[14];
  inv = 1 / (Math.hypot(nx, ny, nz) || 1);
  out[20] = nx * inv; out[21] = ny * inv; out[22] = nz * inv; out[23] = d * inv;

  return out;
}

export function isAABBInFrustum(planes, minX, minY, minZ, maxX, maxY, maxZ) {
  for (let i = 0; i < 24; i += 4) {
    const nx = planes[i];
    const ny = planes[i + 1];
    const nz = planes[i + 2];
    const d = planes[i + 3];
    // Positive vertex test (furthest corner in plane normal direction)
    const px = nx >= 0 ? maxX : minX;
    const py = ny >= 0 ? maxY : minY;
    const pz = nz >= 0 ? maxZ : minZ;
    if (nx * px + ny * py + nz * pz + d < 0) return false;
  }
  return true;
}
