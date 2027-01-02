import { TAU } from '../core/math.js';
import { MeshBuilder } from './meshBuilder.js';

// Procedural full bicycle + rider for the third-person chase camera (V).
// Local coords: bottom-bracket center at ground + 0.31, +Y up, -Z forward.
export function createRiderResources(gl) {
  const darkMetal = [0.16, 0.18, 0.21];
  const alloy = [0.72, 0.76, 0.80];
  const framePaint = [0.85, 0.34, 0.16]; // matches cockpit terracotta-orange frame!
  const tireRubber = [0.10, 0.11, 0.12];
  const jersey = [0.14, 0.56, 0.50];     // crisp alpine teal jersey
  const shorts = [0.11, 0.13, 0.16];
  const skin = [0.88, 0.72, 0.58];
  const helmet = [0.96, 0.96, 0.94];
  const accent = [0.94, 0.64, 0.22];

  const frameMesh = (() => {
    const mb = new MeshBuilder();
    // Main diamond frame (rear axle z=+0.54, BB z=+0.08, seatpost top y=0.84, head tube z=-0.42)
    mb.addCylinder(0, 0.31, 0.08, 0, 0.82, 0.22, 0.022, 0.022, 8, framePaint, 0.28);  // seat tube
    mb.addCylinder(0, 0.80, 0.21, 0, 0.86, -0.36, 0.020, 0.020, 8, framePaint, 0.28); // top tube
    mb.addCylinder(0, 0.31, 0.08, 0, 0.72, -0.40, 0.024, 0.022, 8, framePaint, 0.28); // down tube
    mb.addCylinder(0, 0.68, -0.41, 0, 0.92, -0.34, 0.025, 0.024, 8, framePaint, 0.28);// head tube
    // Rear triangle (chainstays & seatstays)
    for (const s of [-1, 1]) {
      mb.addCylinder(s * 0.03, 0.31, 0.08, s * 0.068, 0.355, 0.54, 0.013, 0.011, 6, framePaint, 0.32);
      mb.addCylinder(s * 0.025, 0.79, 0.21, s * 0.068, 0.355, 0.54, 0.011, 0.010, 6, framePaint, 0.32);
    }
    // Seatpost & saddle
    mb.addCylinder(0, 0.82, 0.22, 0, 0.98, 0.27, 0.015, 0.015, 8, alloy, 0.25);
    mb.addBox(0, 1.00, 0.27, 0.14, 0.05, 0.26, tireRubber, 0.88);
    // Front fork legs & crown
    mb.addBox(0, 0.69, -0.43, 0.14, 0.035, 0.04, darkMetal, 0.3);
    for (const s of [-1, 1]) {
      mb.addCylinder(s * 0.058, 0.68, -0.43, s * 0.058, 0.355, -0.56, 0.018, 0.016, 8, darkMetal, 0.35);
    }
    // Stem + wide handlebars
    mb.addCylinder(0, 0.92, -0.34, 0, 0.96, -0.41, 0.020, 0.018, 8, darkMetal, 0.28);
    mb.addCylinder(-0.34, 0.97, -0.37, 0.34, 0.97, -0.37, 0.014, 0.014, 8, darkMetal, 0.30);
    for (const s of [-1, 1]) {
      mb.addCylinder(s * 0.24, 0.97, -0.37, s * 0.35, 0.97, -0.35, 0.018, 0.018, 8, tireRubber, 0.92);
    }
    // Crank hub & tail light
    mb.addCylinder(-0.07, 0.31, 0.08, 0.07, 0.31, 0.08, 0.045, 0.045, 8, darkMetal, 0.3);
    mb.addBox(0, 0.96, 0.40, 0.04, 0.04, 0.02, [1.0, 0.18, 0.14], 0.2);
    return mb.upload(gl, true);
  })();

  const wheelMesh = (() => {
    const mb = new MeshBuilder();
    mb.addTorusWheel(0.323, 0.032, 26, 8, tireRubber, 0.92, true);
    mb.addTorusWheel(0.292, 0.012, 22, 6, [0.24, 0.26, 0.29], 0.32);
    mb.addCylinder(-0.05, 0, 0, 0.05, 0, 0, 0.024, 0.024, 8, alloy, 0.22);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      mb.addCylinder(0, 0, 0, 0, Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0.003, 0.003, 4, alloy, 0.25);
    }
    return mb.upload(gl, true);
  })();

  const riderBodyMesh = (() => {
    const mb = new MeshBuilder();
    // Pelvis on saddle
    mb.addBox(0, 1.07, 0.25, 0.28, 0.14, 0.20, shorts, 0.85);
    // Leaning torso + subtle backpack strip
    mb.addCylinder(0, 1.12, 0.22, 0, 1.50, -0.08, 0.16, 0.17, 10, jersey, 0.82);
    mb.addBox(0, 1.33, 0.12, 0.20, 0.28, 0.09, [0.16, 0.20, 0.24], 0.88);
    mb.addBox(0, 1.34, 0.17, 0.08, 0.20, 0.02, accent, 0.4);
    // Arms reaching smoothly from shoulders to handlebar grips
    for (const s of [-1, 1]) {
      mb.addCylinder(s * 0.19, 1.47, -0.06, s * 0.25, 1.24, -0.22, 0.050, 0.044, 7, jersey, 0.82);
      mb.addCylinder(s * 0.25, 1.24, -0.22, s * 0.29, 0.99, -0.36, 0.042, 0.036, 7, skin, 0.78);
      mb.addSphere(s * 0.29, 0.98, -0.36, 0.042, 0.036, 0.042, 6, 5, darkMetal, 0.9); // gloves
    }
    // Neck, head & aero helmet
    mb.addCylinder(0, 1.50, -0.08, 0, 1.57, -0.11, 0.052, 0.052, 7, skin, 0.8);
    mb.addSphere(0, 1.66, -0.12, 0.105, 0.115, 0.115, 10, 8, skin, 0.76);
    mb.addSphere(0, 1.70, -0.11, 0.118, 0.095, 0.135, 10, 8, helmet, 0.30);
    mb.addBox(0, 1.70, -0.01, 0.06, 0.06, 0.08, accent, 0.3);
    return mb.upload(gl, true);
  })();

  // Single articulated leg segment (origin at hip/knee joint, drawn for left & right sides)
  const thighMesh = (() => {
    const mb = new MeshBuilder();
    mb.addCylinder(0, 0, 0, 0, -0.40, 0, 0.068, 0.052, 7, shorts, 0.85);
    return mb.upload(gl, true);
  })();
  const shinMesh = (() => {
    const mb = new MeshBuilder();
    mb.addCylinder(0, 0, 0, 0, -0.38, 0, 0.048, 0.036, 7, skin, 0.78);
    mb.addBox(0, -0.40, -0.04, 0.09, 0.065, 0.19, darkMetal, 0.82); // cycling shoe
    return mb.upload(gl, true);
  })();

  return { frameMesh, wheelMesh, riderBodyMesh, thighMesh, shinMesh };
}
