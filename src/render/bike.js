import { TAU, DEG, mod, smoothstep } from '../core/math.js';
import { MeshBuilder } from './meshBuilder.js';

export function createBikeResources(gl, getYaw) {
  // ---------- BUILD FIRST-PERSON BICYCLE COCKPIT GEOMETRY ----------
  // Local cockpit coords: camera sits at (0, 0, 0) looking along -Z.
  // Handlebars sit around y = -0.34, z = -0.58; front wheel hub sits around y = -0.88, z = -0.86.
  const bikeFrameMesh = (() => {
    const mb = new MeshBuilder();
    const darkMetal = [0.16, 0.18, 0.21];
    const alloy = [0.70, 0.74, 0.78];
    const framePaint = [0.85, 0.34, 0.16]; // Iconic alpine terracotta-orange frame!
    const gripRubber = [0.10, 0.11, 0.12];
    const accentRing = [0.92, 0.62, 0.22];

    // Curved wide gravel/MTB handlebar
    const barPts = [];
    for (let i = -10; i <= 10; i++) {
      const t = i / 10; // -1..1
      const x = t * 0.39;
      const rise = 0.032 * smoothstep(0.18, 0.65, Math.abs(t));
      const sweep = 0.072 * (t * t);
      barPts.push([x, -0.305 + rise, -0.57 + sweep]);
    }
    mb.addTube(barPts, t => (Math.abs(t - 0.5) < 0.08 ? 0.0175 : 0.013), 10, darkMetal, 0.28);

    // Matte rubber grips + orange lock-on rings + bar-end plugs
    for (const s of [-1, 1]) {
      const x0 = s * 0.255, x1 = s * 0.392;
      const y0 = -0.273, y1 = -0.273;
      const z0 = -0.541, z1 = -0.498;
      mb.addCylinder(x0, y0, z0, x1, y1, z1, 0.0168, 0.0172, 10, gripRubber, 0.94);
      mb.addCylinder(x0 - s*0.008, y0, z0 - 0.002, x0, y0, z0, 0.018, 0.018, 10, accentRing, 0.22);
      mb.addCylinder(x1, y1, z1, x1 + s*0.010, y1, z1 + 0.003, 0.018, 0.017, 10, alloy, 0.25);
      // Brake lever clamp + shifter pod
      mb.addCylinder(s * 0.225, -0.278, -0.549, s * 0.248, -0.276, -0.543, 0.019, 0.019, 8, darkMetal, 0.38);
      // Curved brake cables looping naturally down toward head tube
      mb.addTube([
        [s*0.215, -0.288, -0.562],
        [s*0.185, -0.335, -0.635],
        [s*0.095, -0.405, -0.665],
        [s*0.032, -0.465, -0.625],
      ], 0.0028, 6, [0.08, 0.09, 0.10], 0.7);
    }

    // CNC Stem + top cap + steerer spacers + orange head tube peeking beneath
    mb.addCylinder(0, -0.312, -0.485, 0, -0.305, -0.57, 0.021, 0.019, 10, darkMetal, 0.25);
    mb.addBox(0, -0.305, -0.57, 0.044, 0.042, 0.038, darkMetal, 0.25); // faceplate
    mb.addCylinder(0, -0.345, -0.478, 0, -0.285, -0.485, 0.0175, 0.0175, 10, alloy, 0.2);
    mb.addCylinder(0, -0.286, -0.486, 0, -0.280, -0.487, 0.016, 0.016, 10, accentRing, 0.18);
    // Head tube & top tube receding under camera
    mb.addCylinder(0, -0.52, -0.435, 0, -0.34, -0.480, 0.024, 0.023, 10, framePaint, 0.25);
    mb.addCylinder(0, -0.37, -0.47, 0, -0.58, -0.05, 0.019, 0.022, 8, framePaint, 0.25);

    // GPS computer mount arm extending forward from stem
    mb.addCylinder(0, -0.298, -0.57, 0, -0.282, -0.635, 0.007, 0.007, 6, darkMetal, 0.3);
    // Sleek GPS body angled toward rider
    mb.addBox(0, -0.268, -0.638, 0.088, 0.016, 0.062, [0.11, 0.12, 0.14], 0.45);

    // Headlamp barrel mounted on right side of bar
    mb.addCylinder(0.085, -0.284, -0.585, 0.085, -0.284, -0.632, 0.016, 0.019, 10, darkMetal, 0.25);
    mb.addCylinder(0.085, -0.284, -0.632, 0.085, -0.284, -0.636, 0.016, 0.016, 10, [1.0, 0.96, 0.80], 0.1);

    // Brass bell dome base on left bar
    mb.addCylinder(-0.195, -0.278, -0.556, -0.195, -0.258, -0.556, 0.015, 0.015, 10, darkMetal, 0.35);
    mb.addSphere(-0.195, -0.252, -0.556, 0.017, 0.013, 0.017, 10, 6, [0.92, 0.72, 0.28], 0.12);

    // Upper fork crown & stanchions (rigid relative to handlebars)
    mb.addBox(0, -0.505, -0.49, 0.135, 0.026, 0.038, darkMetal, 0.28);
    for (const s of [-1, 1]) {
      mb.addCylinder(s*0.056, -0.51, -0.49, s*0.056, -0.72, -0.59, 0.016, 0.016, 8, [0.84, 0.72, 0.42], 0.15); // kashima gold stanchions!
    }
    return mb.upload(gl, true);
  })();

  const bikeLeversMesh = (() => {
    const mb = new MeshBuilder();
    const alloy = [0.76, 0.78, 0.82];
    for (const s of [-1, 1]) {
      mb.addTube([
        [s*0.23, -0.284, -0.562],
        [s*0.265, -0.286, -0.595],
        [s*0.325, -0.288, -0.588],
        [s*0.348, -0.288, -0.578],
      ], 0.0055, 6, alloy, 0.2);
    }
    return mb.upload(gl, true);
  })();

  const bikeForkLowerMesh = (() => {
    const mb = new MeshBuilder();
    const darkLower = [0.14, 0.16, 0.18];
    const frameAccent = [0.85, 0.34, 0.16];
    for (const s of [-1, 1]) {
      mb.addCylinder(s*0.056, -0.66, -0.562, s*0.056, -0.92, -0.69, 0.021, 0.018, 8, darkLower, 0.38);
      mb.addBox(s*0.057, -0.75, -0.605, 0.008, 0.075, 0.026, frameAccent, 0.28);
    }
    // Fork arch bridge
    mb.addBox(0, -0.655, -0.585, 0.125, 0.022, 0.026, darkLower, 0.35);
    return mb.upload(gl, true);
  })();

  const bikeWheelMesh = (() => {
    const mb = new MeshBuilder();
    // Centered at (0,0,0) in YZ plane; outer radius ~0.36m
    mb.addTorusWheel(0.325, 0.032, 32, 10, [0.11, 0.12, 0.13], 0.92, true); // knobby MTB tire
    mb.addTorusWheel(0.294, 0.012, 28, 6, [0.22, 0.24, 0.27], 0.3);          // dark alloy rim
    mb.addCylinder(-0.052, 0, 0, 0.052, 0, 0, 0.022, 0.022, 8, [0.75, 0.78, 0.82], 0.2); // hub
    // Disc brake rotor on left
    mb.addTorusWheel(0.088, 0.004, 16, 4, [0.72, 0.74, 0.78], 0.2);
    // Radial spokes
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const s = (i % 2 === 0) ? -1 : 1;
      mb.addCylinder(s * 0.032, 0, 0, 0, Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0.0022, 0.0022, 4, [0.76, 0.78, 0.80], 0.2);
    }
    return mb.upload(gl, true);
  })();

  // Dynamic GPS Computer Screen Quad + Live Canvas Texture
  const gpsCanvas = document.createElement('canvas');
  gpsCanvas.width = 256; gpsCanvas.height = 176;
  const gpsCtx = gpsCanvas.getContext('2d');
  const gpsTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, gpsTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const gpsScreenMesh = (() => {
    const mb = new MeshBuilder();
    mb.addQuadPlane(0, 0, 0, 0.076, 0.052, [1, 1, 1]);
    return mb.upload(gl, true);
  })();

  let lastGpsDraw = 0;
  function updateGpsScreen(now, speedKmh, gear, autoGear, slopePct, distKm, nightAmt) {
    if (now - lastGpsDraw < 90) return;
    lastGpsDraw = now;
    const c = gpsCtx;
    const dark = nightAmt > 0.35;
    c.fillStyle = dark ? '#0b141a' : '#dce6dd';
    c.fillRect(0, 0, 256, 176);
    // Subtle frame line
    c.strokeStyle = dark ? 'rgba(255,208,133,0.4)' : 'rgba(16,24,20,0.22)';
    c.lineWidth = 4;
    c.strokeRect(6, 6, 244, 164);

    // Speed numeral
    c.fillStyle = dark ? '#f8fafc' : '#101a16';
    c.font = '800 84px system-ui, -apple-system, sans-serif';
    c.textAlign = 'center';
    c.fillText(String(Math.round(speedKmh)), 128, 96);

    c.font = '800 22px ui-monospace, monospace';
    c.fillStyle = dark ? '#ffd085' : '#2d4a3a';
    c.fillText('KM/H', 128, 122);

    // Bottom row
    c.textAlign = 'left';
    c.font = '800 26px ui-monospace, monospace';
    c.fillStyle = dark ? '#93e5c5' : '#123024';
    c.fillText(`G${gear}${autoGear ? 'A' : ''}`, 16, 160);
    c.textAlign = 'center';
    c.fillText(`${slopePct >= 0 ? '+' : ''}${Math.round(slopePct)}%`, 128, 160);
    c.textAlign = 'right';
    c.fillText(`${distKm.toFixed(1)}k`, 240, 160);

    // Top bar
    c.textAlign = 'left';
    c.font = '800 18px ui-monospace, monospace';
    c.fillStyle = dark ? 'rgba(255,255,255,0.75)' : 'rgba(16,24,20,0.75)';
    c.fillText('FREEWHEEL', 16, 28);
    c.textAlign = 'right';
    const dirNames = ['N','NE','E','SE','S','SW','W','NW'];
    const deg = mod(-getYaw() / DEG, 360);
    c.fillText(dirNames[Math.round(deg / 45) % 8], 240, 28);

    gl.bindTexture(gl.TEXTURE_2D, gpsTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gpsCanvas);
  }

  return { bikeFrameMesh, bikeLeversMesh, bikeForkLowerMesh, bikeWheelMesh, gpsScreenMesh, gpsTex, updateGpsScreen };
}
