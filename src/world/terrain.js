import { PI, clamp, lerp, smoothstep, fbm2 } from '../core/math.js';
import { ROAD_HALF, ROAD_SHOULDER, TRAIL_HALF, TRAIL_SHOULDER, getRoadCoords } from './roads.js';

export const SEA_LEVEL = 0.0;

export const SURF = {
  GRASS: 0,
  ASPHALT: 1,
  GRAVEL: 2,
  SAND: 3,
  SNOW: 4,
  ROCK: 5,
  WATER: 6,
  BRIDGE: 7,
};
export const SURF_META = {
  [SURF.GRASS]:   { name: 'Meadow Grass',    drag: 0.032, vib: 0.25, color: '#6ee7b7' },
  [SURF.ASPHALT]: { name: 'Asphalt Road',    drag: 0.0048, vib: 0.03, color: '#e2e8f0' },
  [SURF.GRAVEL]:  { name: 'Gravel Trail',    drag: 0.0125, vib: 0.19, color: '#d6a46d' },
  [SURF.SAND]:    { name: 'Coastal Sand',    drag: 0.048, vib: 0.16, color: '#facc75' },
  [SURF.SNOW]:    { name: 'Alpine Snow',     drag: 0.038, vib: 0.10, color: '#bae6fd' },
  [SURF.ROCK]:    { name: 'Mountain Rock',   drag: 0.024, vib: 0.34, color: '#94a3b8' },
  [SURF.WATER]:   { name: 'Shallow Water',   drag: 0.115, vib: 0.14, color: '#38bdf8' },
  [SURF.BRIDGE]:  { name: 'Timber Bridge',   drag: 0.0068, vib: 0.12, color: '#f59e0b' },
};

export function getBiomeWeights(x, z) {
  // Smooth radial flavor near spawn + infinite noise regions
  const nTemp = fbm2(x * 0.0011 + 100.3, z * 0.0011 - 44.7, 2); // -1..1
  const nElev = fbm2(x * 0.00135 - 71.2, z * 0.00135 + 88.5, 3); // -1..1
  // Gentle valley shaping near origin: scenic lake to SW/SE, highlands north
  const dist0 = Math.hypot(x, z);
  const near = 1.0 - smoothstep(180, 520, dist0);
  const spawnLake = Math.exp(-((x - 105) * (x - 105) + (z + 185) * (z + 185)) / (115 * 115));
  const coastalBay = Math.exp(-((x + 175) * (x + 175) + (z - 210) * (z - 210)) / (155 * 155));
  const northRidge = smoothstep(-20, -290, z) * smoothstep(520, 120, Math.abs(x));
  const alpineBias = nElev + northRidge * 0.58 * near;
  const coastBias = smoothstep(0.18, -0.35, nElev) - spawnLake * 0.7 - coastalBay * 0.85;
  return { nTemp, nElev, alpineBias, coastBias, spawnLake, coastalBay, near, northRidge };
}

export function getRawTerrainHeight(x, z) {
  const b = getBiomeWeights(x, z);
  // Large rolling hills
  const macro = fbm2(x * 0.0016 + 12.7, z * 0.0016 - 5.4, 3);
  const hills = fbm2(x * 0.0048 - 31.1, z * 0.0048 + 22.9, 3);
  const detail = fbm2(x * 0.013 + 7.2, z * 0.013 - 9.8, 2);

  // Ridged alpine mountains
  const rRaw = 1.0 - Math.abs(fbm2(x * 0.0021 - 40.5, z * 0.0021 + 18.2, 3));
  const ridge = rRaw * rRaw;

  let h = 14.0 + macro * 22.0 + hills * 11.5 + detail * 2.1;

  // Dramatic alpine peaks in high-elevation zones
  const alpineMask = smoothstep(0.16, 0.62, b.alpineBias);
  h += alpineMask * (24.0 + ridge * 64.0);

  // Broad valleys & coastal lakes/ocean inlets
  const lowMask = smoothstep(-0.18, -0.52, b.nElev);
  h -= lowMask * 26.0;

  // Guaranteed scenic valley + gentle downhill vista right from spawn (facing -Z)
  const spawnBowl = Math.exp(-(x * x + (z + 20) * (z + 20)) / (130 * 130));
  const vistaDrop = Math.exp(-(x * x + (z + 85) * (z + 85)) / (95 * 95));
  h = lerp(h, 19.0 + Math.sin(z * 0.014) * 3.8 + hills * 2.8, spawnBowl * 0.78);
  h -= vistaDrop * 5.2;

  // Scenic emerald lake north-east ahead & wide turquoise bay south-west
  h -= b.spawnLake * 24.0;
  h -= b.coastalBay * 28.0;

  // Gently clamp abyssal seabed
  if (h < -14) h = -14 + (h + 14) * 0.25;
  return h;
}

export function getBiomeName(x, z, h) {
  const b = getBiomeWeights(x, z);
  if (h < SEA_LEVEL + 0.5) return 'Crystal Lagoon';
  if (h > 56) return 'Alpine Ridge';
  if (h < 3.6 && (b.coastalBay > 0.12 || b.nElev < -0.14)) return 'Coastal Causeway';
  if (b.nTemp > 0.28 && h > 10 && h < 42) return 'Autumn Grove';
  if (b.alpineBias > 0.14 || h > 28) return 'Pine Highlands';
  return 'Emerald Valley';
}

// Fast terrain height & surface query with sculpted roads + arched wooden bridges over water
export function sampleWorld(x, z) {
  const rc = getRoadCoords(x, z);
  const rawH = getRawTerrainHeight(x, z);

  // Smooth the small bumps along road/trail corridors
  const roadBlend = 1.0 - smoothstep(ROAD_HALF, ROAD_SHOULDER, rc.dRoad);
  const trailBlend = (1.0 - smoothstep(TRAIL_HALF, TRAIL_SHOULDER, rc.dTrail)) * (1.0 - roadBlend);

  let h = rawH;
  if (roadBlend > 0.001) {
    // Average adjacent samples slightly perpendicular for level roadbed
    const eps = 3.2;
    const hAvg = (
      getRawTerrainHeight(x + eps, z) +
      getRawTerrainHeight(x - eps, z) +
      getRawTerrainHeight(x, z + eps) +
      getRawTerrainHeight(x, z - eps) +
      rawH * 2
    ) / 6;
    h = lerp(rawH, hAvg, roadBlend * 0.85);
  }

  // Arched wooden bridge where a paved road or gravel trail crosses water
  const isBridgeRoad = rc.dRoad < ROAD_HALF + 0.65 && h < SEA_LEVEL + 1.5;
  let bridgeFactor = 0;
  if (rawH < SEA_LEVEL + 1.9 && roadBlend > 0.02) {
    const waterDepth = clamp((SEA_LEVEL + 1.9 - rawH) / 4.2, 0, 1);
    const bridgeDeck = SEA_LEVEL + 2.45 + Math.sin(waterDepth * PI * 0.5) * 1.45;
    h = lerp(h, Math.max(h, bridgeDeck), smoothstep(0.0, 0.9, roadBlend));
    bridgeFactor = waterDepth * smoothstep(ROAD_HALF + 1.5, ROAD_HALF - 0.5, rc.dRoad);
  }

  // Surface classification
  let surf = SURF.GRASS;
  if (rc.dRoad < ROAD_HALF) {
    surf = (rawH < SEA_LEVEL + 0.35) ? SURF.BRIDGE : SURF.ASPHALT;
  } else if (rc.dTrail < TRAIL_HALF) {
    surf = SURF.GRAVEL;
  } else if (h < SEA_LEVEL - 0.12) {
    surf = SURF.WATER;
  } else if (h < SEA_LEVEL + 2.1) {
    surf = SURF.SAND;
  } else if (h > 57) {
    surf = SURF.SNOW;
  }

  return { h, rawH, surf, dRoad: rc.dRoad, dTrail: rc.dTrail, bridgeFactor, rc, roadBlend, trailBlend, isBridgeRoad };
}

export function sampleHeight(x, z) {
  return sampleWorld(x, z).h;
}

export function sampleNormal(x, z, out) {
  const e = 0.7;
  const hx = sampleHeight(x + e, z) - sampleHeight(x - e, z);
  const hz = sampleHeight(x, z + e) - sampleHeight(x, z - e);
  let nx = -hx, ny = 2 * e, nz = -hz;
  const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
  out[0] = nx * inv; out[1] = ny * inv; out[2] = nz * inv;
  return out;
}
