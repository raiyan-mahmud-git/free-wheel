import { PI } from '../core/math.js';
import { MeshBuilder } from './meshBuilder.js';

export function createPropResources(gl) {
  // ---------- BUILD SKY CUBE & BEACON BEAM ----------
  const skyVAO = (() => {
    const s = 1;
    const v = new Float32Array([
      -s,-s,s, s,-s,s, s,s,s, -s,s,s,
      -s,-s,-s, -s,s,-s, s,s,-s, s,-s,-s,
      -s,s,-s, -s,s,s, s,s,s, s,s,-s,
      -s,-s,-s, s,-s,-s, s,-s,s, -s,-s,s,
      s,-s,-s, s,s,-s, s,s,s, s,-s,s,
      -s,-s,-s, -s,-s,s, -s,s,s, -s,s,-s,
    ]);
    const idx = new Uint16Array([
      0,1,2,0,2,3, 4,5,6,4,6,7, 8,9,10,8,10,11,
      12,13,14,12,14,15, 16,17,18,16,18,19, 20,21,22,20,22,23
    ]);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: idx.length };
  })();

  const beamMesh = (() => {
    const mb = new MeshBuilder();
    mb.addCylinder(0, 0, 0, 0, 1, 0, 1.0, 0.35, 12, [1, 1, 1], 0, false);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mb.pos), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mb.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: mb.idx.length };
  })();

  // ---------- BUILD INSTANCED WORLD PROP PROTOTYPES ----------
  function makePropMesh(buildFn) {
    const mb = new MeshBuilder();
    buildFn(mb);
    return mb.upload(gl, false);
  }

  const PROP_MESH = {
    pine: makePropMesh(mb => {
      mb.addCylinder(0, -0.3, 0, 0, 2.2, 0, 0.28, 0.16, 6, [0.34, 0.22, 0.14], 0.9);
      mb.addCone(0, 1.7, 0, 2.05, 3.0, 7, [0.16, 0.35, 0.19]);
      mb.addCone(0, 3.5, 0, 1.62, 2.7, 7, [0.19, 0.40, 0.21]);
      mb.addCone(0, 5.1, 0, 1.15, 2.2, 7, [0.22, 0.45, 0.23]);
    }),
    broadleaf: makePropMesh(mb => {
      mb.addCylinder(0, -0.3, 0, 0, 2.6, 0, 0.32, 0.18, 6, [0.42, 0.32, 0.22], 0.9);
      mb.addSphere(0, 4.1, 0, 2.25, 1.85, 2.15, 8, 6, [0.34, 0.56, 0.22]);
      mb.addSphere(1.1, 3.6, 0.6, 1.25, 1.15, 1.2, 6, 5, [0.38, 0.60, 0.24]);
      mb.addSphere(-1.0, 3.8, -0.5, 1.35, 1.2, 1.25, 6, 5, [0.29, 0.50, 0.19]);
    }),
    rock: makePropMesh(mb => {
      mb.addSphere(0, 0.25, 0, 1.15, 0.72, 0.95, 7, 5, [0.47, 0.46, 0.45], 0.92);
      mb.addSphere(0.55, 0.1, 0.35, 0.68, 0.48, 0.62, 6, 4, [0.41, 0.40, 0.39], 0.92);
    }),
    cottage: makePropMesh(mb => {
      // Timber & plaster alpine cabin with pitched roof & glowing windows
      mb.addBox(0, 1.6, 0, 5.6, 3.4, 4.4, [0.84, 0.80, 0.72], 0.9);
      mb.addBox(0, 0.15, 0, 5.85, 0.6, 4.65, [0.42, 0.40, 0.38], 0.9);
      // Roof slopes
      mb.addBox(0, 3.85, 1.25, 6.2, 0.3, 3.1, [0.56, 0.26, 0.18], 0.85);
      mb.addBox(0, 3.85, -1.25, 6.2, 0.3, 3.1, [0.50, 0.23, 0.16], 0.85);
      // Gable peak
      mb.addCylinder(0, 3.2, 0, 0, 4.65, 0, 2.2, 0.2, 4, [0.48, 0.34, 0.22], 0.9);
      // Chimney
      mb.addBox(1.8, 4.6, -0.7, 0.7, 1.7, 0.7, [0.44, 0.40, 0.38], 0.9);
      // Warm glowing windows (emissive sentinel rgb > 1.5)
      mb.addBox(-1.4, 1.85, 2.22, 0.85, 0.85, 0.08, [2.0, 1.55, 0.75], 0.3);
      mb.addBox(1.4, 1.85, 2.22, 0.85, 0.85, 0.08, [2.0, 1.55, 0.75], 0.3);
      mb.addBox(0, 1.15, 2.23, 1.0, 2.0, 0.08, [0.36, 0.24, 0.15], 0.8);
      mb.addBox(2.82, 1.85, 0, 0.08, 0.85, 0.85, [2.0, 1.55, 0.75], 0.3);
    }),
    windmill: makePropMesh(mb => {
      mb.addCylinder(0, -0.4, 0, 0, 9.5, 0, 2.3, 1.15, 8, [0.88, 0.85, 0.78], 0.85);
      mb.addCone(0, 9.4, 0, 1.55, 1.9, 8, [0.44, 0.25, 0.18], 0.8);
      mb.addBox(0, 1.2, 2.1, 1.1, 2.1, 0.3, [0.36, 0.24, 0.16], 0.85);
      mb.addBox(0, 5.8, 1.58, 0.75, 0.85, 0.1, [2.0, 1.6, 0.8], 0.3);
    }),
    windmillBlades: makePropMesh(mb => {
      mb.addCylinder(0, 0, -0.35, 0, 0, 0.45, 0.38, 0.38, 8, [0.32, 0.22, 0.15], 0.75);
      for (let i = 0; i < 4; i++) {
        const a = i * PI * 0.5;
        const dx = Math.cos(a), dy = Math.sin(a);
        mb.addCylinder(0, 0, 0.28, dx * 6.4, dy * 6.4, 0.28, 0.14, 0.09, 5, [0.44, 0.30, 0.18], 0.8);
        // Sail panel offset along blade
        const sx = dx * 3.8 - dy * 0.55, sy = dy * 3.8 + dx * 0.55;
        mb.addCylinder(dx*1.4 - dy*0.48, dy*1.4 + dx*0.48, 0.3, dx*6.1 - dy*0.48, dy*6.1 + dx*0.48, 0.3, 0.42, 0.42, 4, [0.96, 0.93, 0.84], 0.9);
      }
    }),
    post: makePropMesh(mb => {
      mb.addBox(0, 0.55, 0, 0.16, 1.4, 0.16, [0.46, 0.34, 0.22], 0.9);
      mb.addBox(0, 0.95, 0.09, 0.14, 0.12, 0.03, [2.0, 1.5, 0.6], 0.3);
    }),
    rail: makePropMesh(mb => {
      mb.addBox(0, 0.6, 0, 0.22, 1.5, 0.22, [0.42, 0.28, 0.16], 0.9);
      mb.addBox(0, 1.05, 0, 0.12, 0.14, 3.6, [0.54, 0.38, 0.24], 0.85);
      mb.addBox(0, 0.62, 0, 0.10, 0.12, 3.6, [0.50, 0.35, 0.22], 0.85);
    }),
    tuft: makePropMesh(mb => {
      mb.addBox(0, 0.22, 0, 0.08, 0.46, 0.32, [0.46, 0.68, 0.28], 0.9);
      mb.addBox(0, 0.24, 0, 0.32, 0.44, 0.08, [0.42, 0.64, 0.26], 0.9);
      mb.addSphere(0.08, 0.44, 0.06, 0.08, 0.07, 0.08, 4, 3, [0.95, 0.85, 0.35], 0.8);
    }),
    gate: makePropMesh(mb => {
      // Scenic timber trail arch gate
      mb.addCylinder(-4.5, -0.3, 0, -4.5, 4.9, 0, 0.24, 0.20, 6, [0.48, 0.32, 0.18], 0.85);
      mb.addCylinder(4.5, -0.3, 0, 4.5, 4.9, 0, 0.24, 0.20, 6, [0.48, 0.32, 0.18], 0.85);
      mb.addBox(0, 4.85, 0, 10.1, 0.48, 0.44, [0.44, 0.28, 0.16], 0.85);
      mb.addBox(0, 4.42, 0, 8.8, 0.22, 0.18, [2.0, 1.55, 0.65], 0.25);
    }),
    ramp: makePropMesh(mb => {
      // Trail jump kicker ramp aligned along -Z
      mb.addBox(0, 0.12, 2.0, 3.2, 0.24, 1.8, [0.58, 0.42, 0.26], 0.85);
      mb.addBox(0, 0.34, 0.7, 3.2, 0.68, 1.6, [0.62, 0.44, 0.26], 0.85);
      mb.addBox(0, 0.60, -0.7, 3.2, 1.2, 1.4, [0.66, 0.48, 0.28], 0.85);
      mb.addBox(0, 1.18, -1.35, 3.25, 0.12, 0.22, [2.0, 1.4, 0.4], 0.3);
    }),
    cairn: makePropMesh(mb => {
      // Summit beacon landmark cairn
      mb.addCylinder(0, -0.3, 0, 0, 1.4, 0, 1.65, 1.05, 7, [0.48, 0.48, 0.48], 0.9);
      mb.addCylinder(0, 1.2, 0, 0, 6.4, 0, 0.14, 0.08, 6, [0.85, 0.85, 0.88], 0.4);
      mb.addBox(0.95, 5.4, 0, 1.9, 0.95, 0.08, [2.0, 1.38, 0.55], 0.5);
    }),
  };

  // Instanced batch helper
  function attachInstanceBuffers(mesh) {
    gl.bindVertexArray(mesh.vao);
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(3, 1);

    const rotBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, rotBuf);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(4, 1);

    const tintBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tintBuf);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(5, 1);
    gl.bindVertexArray(null);
    return { posBuf, rotBuf, tintBuf };
  }

  const INST_BUFS = {};
  for (const k of Object.keys(PROP_MESH)) INST_BUFS[k] = attachInstanceBuffers(PROP_MESH[k]);

  return { skyVAO, beamMesh, PROP_MESH, INST_BUFS };
}
