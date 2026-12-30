import { TAU, lerp, smoothstep } from '../core/math.js';

export function getAtmosphere(t) {
  // t in [0, 1): 0.25 dawn, 0.50 noon, 0.75 sunset, 0.0/1.0 midnight
  const angle = (t - 0.25) * TAU;
  const sunY = Math.sin(angle);
  const sunX = Math.cos(angle) * 0.68;
  const sunZ = -0.68; // keeps warm sun slightly in the forward vista!
  const sl = Math.hypot(sunX, sunY, sunZ) || 1;
  const sunDir = [sunX / sl, sunY / sl, sunZ / sl];

  const dayAmt = smoothstep(-0.08, 0.22, sunY);
  const goldenAmt = Math.exp(-Math.pow((sunY - 0.14) / 0.20, 2));
  const nightAmt = smoothstep(0.06, -0.18, sunY);

  const zenith = [
    lerp(lerp(0.03, 0.12, dayAmt), 0.36, goldenAmt * 0.7),
    lerp(lerp(0.06, 0.39, dayAmt), 0.28, goldenAmt * 0.65),
    lerp(lerp(0.15, 0.80, dayAmt), 0.52, goldenAmt * 0.62),
  ];
  const horizon = [
    lerp(lerp(0.07, 0.68, dayAmt), 1.00, goldenAmt * 0.88),
    lerp(lerp(0.11, 0.82, dayAmt), 0.56, goldenAmt * 0.82),
    lerp(lerp(0.20, 0.96, dayAmt), 0.34, goldenAmt * 0.76),
  ];
  const sunColor = [
    lerp(lerp(0.16, 1.0, dayAmt), 1.08, goldenAmt),
    lerp(lerp(0.20, 0.96, dayAmt), 0.66, goldenAmt),
    lerp(lerp(0.32, 0.88, dayAmt), 0.34, goldenAmt),
  ];
  const ambient = [
    lerp(0.12, 0.36, dayAmt) + goldenAmt * 0.15,
    lerp(0.16, 0.42, dayAmt) + goldenAmt * 0.04,
    lerp(0.28, 0.54, dayAmt),
  ];
  const fogDensity = lerp(0.0021, 0.0026, nightAmt * 0.5 + goldenAmt * 0.25);

  return { sunDir, zenith, horizon, sunColor, ambient, dayAmt, nightAmt, goldenAmt, fogDensity };
}
