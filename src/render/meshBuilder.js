import { PI, TAU } from '../core/math.js';

// Generic MeshBuilder for instanced props & bicycle cockpit
export class MeshBuilder {
  constructor() {
    this.pos = []; this.norm = []; this.col = []; this.uv = []; this.rough = []; this.idx = [];
  }
  vCount() { return this.pos.length / 3; }
  addVert(x, y, z, nx, ny, nz, r, g, b, u = 0, v = 0, rough = 0.6) {
    this.pos.push(x, y, z);
    this.norm.push(nx, ny, nz);
    this.col.push(r, g, b);
    this.uv.push(u, v);
    this.rough.push(rough);
    return this.vCount() - 1;
  }
  addTri(a, b, c) { this.idx.push(a, b, c); }
  addQuad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }

  addBox(cx, cy, cz, sx, sy, sz, color, rough = 0.65) {
    const [r, g, b] = color;
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const faces = [
      [[0,0,1],  [-hx,-hy,hz], [hx,-hy,hz], [hx,hy,hz], [-hx,hy,hz]],
      [[0,0,-1], [hx,-hy,-hz], [-hx,-hy,-hz], [-hx,hy,-hz], [hx,hy,-hz]],
      [[1,0,0],  [hx,-hy,hz], [hx,-hy,-hz], [hx,hy,-hz], [hx,hy,hz]],
      [[-1,0,0], [-hx,-hy,-hz], [-hx,-hy,hz], [-hx,hy,hz], [-hx,hy,-hz]],
      [[0,1,0],  [-hx,hy,hz], [hx,hy,hz], [hx,hy,-hz], [-hx,hy,-hz]],
      [[0,-1,0], [-hx,-hy,-hz], [hx,-hy,-hz], [hx,-hy,hz], [-hx,-hy,hz]],
    ];
    for (const [n, p0, p1, p2, p3] of faces) {
      const i = this.vCount();
      this.addVert(cx+p0[0], cy+p0[1], cz+p0[2], n[0], n[1], n[2], r, g, b, 0, 1, rough);
      this.addVert(cx+p1[0], cy+p1[1], cz+p1[2], n[0], n[1], n[2], r, g, b, 1, 1, rough);
      this.addVert(cx+p2[0], cy+p2[1], cz+p2[2], n[0], n[1], n[2], r, g, b, 1, 0, rough);
      this.addVert(cx+p3[0], cy+p3[1], cz+p3[2], n[0], n[1], n[2], r, g, b, 0, 0, rough);
      this.addQuad(i, i+1, i+2, i+3);
    }
  }

  addCylinder(x0, y0, z0, x1, y1, z1, r0, r1, segs, color, rough = 0.5, cap = true) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    // Build orthonormal basis
    const ax = Math.abs(uy) < 0.9 ? 0 : 1, ay = Math.abs(uy) < 0.9 ? 1 : 0, az = 0;
    let bx = uy*az - uz*ay, by = uz*ax - ux*az, bz = ux*ay - uy*ax;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl; by /= bl; bz /= bl;
    const cx = uy*bz - uz*by, cy = uz*bx - ux*bz, cz = ux*by - uy*bx;
    const [cr, cg, cb] = color;

    const base = this.vCount();
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = bx*ca + cx*sa, ny = by*ca + cy*sa, nz = bz*ca + cz*sa;
      this.addVert(x0 + nx*r0, y0 + ny*r0, z0 + nz*r0, nx, ny, nz, cr, cg, cb, i/segs, 0, rough);
      this.addVert(x1 + nx*r1, y1 + ny*r1, z1 + nz*r1, nx, ny, nz, cr, cg, cb, i/segs, 1, rough);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i*2;
      this.addQuad(a, a+2, a+3, a+1);
    }
    if (cap && r0 > 0.0005) {
      const ci = this.addVert(x0, y0, z0, -ux, -uy, -uz, cr, cg, cb, 0.5, 0.5, rough);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * TAU, a2 = ((i+1) / segs) * TAU;
        const p1 = this.addVert(x0+(bx*Math.cos(a)+cx*Math.sin(a))*r0, y0+(by*Math.cos(a)+cy*Math.sin(a))*r0, z0+(bz*Math.cos(a)+cz*Math.sin(a))*r0, -ux,-uy,-uz, cr,cg,cb, 0,0, rough);
        const p2 = this.addVert(x0+(bx*Math.cos(a2)+cx*Math.sin(a2))*r0, y0+(by*Math.cos(a2)+cy*Math.sin(a2))*r0, z0+(bz*Math.cos(a2)+cz*Math.sin(a2))*r0, -ux,-uy,-uz, cr,cg,cb, 0,0, rough);
        this.addTri(ci, p2, p1);
      }
    }
    if (cap && r1 > 0.0005) {
      const ci = this.addVert(x1, y1, z1, ux, uy, uz, cr, cg, cb, 0.5, 0.5, rough);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * TAU, a2 = ((i+1) / segs) * TAU;
        const p1 = this.addVert(x1+(bx*Math.cos(a)+cx*Math.sin(a))*r1, y1+(by*Math.cos(a)+cy*Math.sin(a))*r1, z1+(bz*Math.cos(a)+cz*Math.sin(a))*r1, ux,uy,uz, cr,cg,cb, 0,0, rough);
        const p2 = this.addVert(x1+(bx*Math.cos(a2)+cx*Math.sin(a2))*r1, y1+(by*Math.cos(a2)+cy*Math.sin(a2))*r1, z1+(bz*Math.cos(a2)+cz*Math.sin(a2))*r1, ux,uy,uz, cr,cg,cb, 0,0, rough);
        this.addTri(ci, p1, p2);
      }
    }
  }

  addTube(pts, radiusFn, segs, color, rough = 0.45) {
    const [cr, cg, cb] = color;
    const rings = [];
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k];
      const prev = pts[Math.max(0, k - 1)];
      const next = pts[Math.min(pts.length - 1, k + 1)];
      let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      const ax = Math.abs(ty) < 0.85 ? 0 : 1, ay = Math.abs(ty) < 0.85 ? 1 : 0, az = 0;
      let bx = ty*az - tz*ay, by = tz*ax - tx*az, bz = tx*ay - ty*ax;
      const bl = Math.hypot(bx, by, bz) || 1;
      bx /= bl; by /= bl; bz /= bl;
      const cx = ty*bz - tz*by, cy = tz*bx - tx*bz, cz = tx*by - ty*bx;
      const rad = typeof radiusFn === 'function' ? radiusFn(k / (pts.length - 1)) : radiusFn;
      const ring = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const nx = bx*ca + cx*sa, ny = by*ca + cy*sa, nz = bz*ca + cz*sa;
        ring.push(this.addVert(p[0]+nx*rad, p[1]+ny*rad, p[2]+nz*rad, nx, ny, nz, cr, cg, cb, i/segs, k/(pts.length-1), rough));
      }
      rings.push(ring);
    }
    for (let k = 0; k < rings.length - 1; k++) {
      for (let i = 0; i < segs; i++) {
        this.addQuad(rings[k][i], rings[k][i+1], rings[k+1][i+1], rings[k+1][i]);
      }
    }
  }

  addSphere(cx, cy, cz, rx, ry, rz, segU, segV, color, rough = 0.7) {
    const [cr, cg, cb] = color;
    const base = this.vCount();
    for (let v = 0; v <= segV; v++) {
      const phi = (v / segV) * PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let u = 0; u <= segU; u++) {
        const th = (u / segU) * TAU;
        const nx = sp * Math.cos(th), ny = cp, nz = sp * Math.sin(th);
        this.addVert(cx + nx*rx, cy + ny*ry, cz + nz*rz, nx, ny, nz, cr, cg, cb, u/segU, v/segV, rough);
      }
    }
    for (let v = 0; v < segV; v++) {
      for (let u = 0; u < segU; u++) {
        const a = base + v*(segU+1) + u;
        const b = a + segU + 1;
        this.addQuad(a, a+1, b+1, b);
      }
    }
  }

  addCone(cx, cy, cz, r, h, segs, color, rough = 0.78) {
    const [cr, cg, cb] = color;
    const apex = this.vCount();
    const slant = r / Math.hypot(r, h);
    const up = h / Math.hypot(r, h);
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU;
      const a1 = ((i + 1) / segs) * TAU;
      const am = (a0 + a1) * 0.5;
      const i0 = this.addVert(cx, cy + h, cz, Math.cos(am)*up, slant, Math.sin(am)*up, cr*1.08, cg*1.08, cb*1.08, 0.5, 1, rough);
      const i1 = this.addVert(cx + Math.cos(a0)*r, cy, cz + Math.sin(a0)*r, Math.cos(a0)*up, slant, Math.sin(a0)*up, cr*0.86, cg*0.86, cb*0.86, 0, 0, rough);
      const i2 = this.addVert(cx + Math.cos(a1)*r, cy, cz + Math.sin(a1)*r, Math.cos(a1)*up, slant, Math.sin(a1)*up, cr*0.86, cg*0.86, cb*0.86, 1, 0, rough);
      this.addTri(i0, i2, i1);
    }
  }

  addTorusWheel(radius, tubeR, segsU, segsV, color, rough = 0.85, knobby = false) {
    // Wheel lies in YZ plane, axle along X!
    const [cr, cg, cb] = color;
    const base = this.vCount();
    for (let u = 0; u <= segsU; u++) {
      const th = (u / segsU) * TAU;
      const ct = Math.cos(th), st = Math.sin(th);
      const knob = knobby && (u % 2 === 0) ? 1.18 : 1.0;
      for (let v = 0; v <= segsV; v++) {
        const ph = (v / segsV) * TAU;
        const cp = Math.cos(ph), sp = Math.sin(ph);
        const rr = tubeR * (cp > 0.25 ? knob : 1.0);
        const px = rr * sp;
        const py = (radius + rr * cp) * ct;
        const pz = (radius + rr * cp) * st;
        this.addVert(px, py, pz, sp, cp * ct, cp * st, cr, cg, cb, u/segsU, v/segsV, rough);
      }
    }
    for (let u = 0; u < segsU; u++) {
      for (let v = 0; v < segsV; v++) {
        const a = base + u*(segsV+1) + v;
        const b = a + segsV + 1;
        this.addQuad(a, b, b+1, a+1);
      }
    }
  }

  addQuadPlane(cx, cy, cz, w, h, color) {
    // Faces +Z by default (angled toward camera)
    const [r, g, b] = color;
    const hw = w * 0.5, hh = h * 0.5;
    const i = this.vCount();
    this.addVert(cx-hw, cy-hh, cz, 0, 0, 1, r, g, b, 0, 1, 0.2);
    this.addVert(cx+hw, cy-hh, cz, 0, 0, 1, r, g, b, 1, 1, 0.2);
    this.addVert(cx+hw, cy+hh, cz, 0, 0, 1, r, g, b, 1, 0, 0.2);
    this.addVert(cx-hw, cy+hh, cz, 0, 0, 1, r, g, b, 0, 0, 0.2);
    this.addQuad(i, i+1, i+2, i+3);
  }

  upload(gl, includeUV = false) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const addBuf = (loc, data, size) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      return b;
    };
    const posBuf = addBuf(0, this.pos, 3);
    const normBuf = addBuf(1, this.norm, 3);
    const colBuf = addBuf(2, this.col, 3);
    if (includeUV) {
      addBuf(3, this.uv, 2);
      addBuf(4, this.rough, 1);
    }
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(this.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: this.idx.length, bufs: { posBuf, normBuf, colBuf, ib } };
  }
}
