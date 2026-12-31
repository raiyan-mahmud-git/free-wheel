import { SEA_LEVEL, SURF, sampleWorld } from './terrain.js';

export const MINIMAP_TILE_WORLD = 256;
export const MINIMAP_TILE_RES = 64; // 4m per pixel

export function terrainMapColor(x, z) {
  const s = sampleWorld(x, z);
  if (s.surf === SURF.BRIDGE) return [178, 126, 74];
  if (s.surf === SURF.ASPHALT) return [226, 224, 214];
  if (s.surf === SURF.GRAVEL) return [184, 150, 108];
  if (s.rawH < SEA_LEVEL - 0.1) return [36, 98, 128];
  if (s.h < SEA_LEVEL + 2.0) return [196, 178, 128];
  if (s.h > 56) return [220, 232, 240];
  if (s.h > 34) return [72, 104, 72];
  return [88, 134, 74];
}

export function generateWorldMapPixels(centerX, centerZ, range = 900, res = 260) {
  const pixels = new Uint8ClampedArray(res * res * 4);
  for (let py = 0; py < res; py++) {
    const wz = centerZ + ((py / res) - 0.5) * range * 2;
    for (let px = 0; px < res; px++) {
      const wx = centerX + ((px / res) - 0.5) * range * 2;
      const [r, g, b] = terrainMapColor(wx, wz);
      const i = (py * res + px) * 4;
      pixels[i] = r;
      pixels[i + 1] = g;
      pixels[i + 2] = b;
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}

export function generateMinimapTilePixels(tx, tz, res = MINIMAP_TILE_RES, worldSize = MINIMAP_TILE_WORLD) {
  const ox = tx * worldSize;
  const oz = tz * worldSize;
  const pixels = new Uint8ClampedArray(res * res * 4);
  for (let py = 0; py < res; py++) {
    const wz = oz + ((py + 0.5) / res) * worldSize;
    for (let px = 0; px < res; px++) {
      const wx = ox + ((px + 0.5) / res) * worldSize;
      const [r, g, b] = terrainMapColor(wx, wz);
      const i = (py * res + px) * 4;
      pixels[i] = r;
      pixels[i + 1] = g;
      pixels[i + 2] = b;
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}
