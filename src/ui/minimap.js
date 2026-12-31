import { TAU } from '../core/math.js';
import { LANDMARKS } from '../world/landmarks.js';
import { state } from '../core/state.js';
import {
  MINIMAP_TILE_WORLD,
  MINIMAP_TILE_RES,
  terrainMapColor,
  generateMinimapTilePixels,
} from '../world/mapData.js';
import { isWorkerAvailable, requestMinimapTile } from '../world/workerClient.js';

export { terrainMapColor };

const miniCanvas = document.getElementById('minimap-canvas');
const miniCtx = miniCanvas.getContext('2d');

const MAX_TILE_CACHE = 48;
const tileCache = new Map();
const inFlight = new Set();

function tileKey(tx, tz) {
  return `${tx},${tz}`;
}

function storeTileCanvas(key, pixels, res) {
  const off = document.createElement('canvas');
  off.width = res;
  off.height = res;
  const oc = off.getContext('2d');
  oc.putImageData(new ImageData(pixels, res, res), 0, 0);
  if (tileCache.has(key)) tileCache.delete(key);
  tileCache.set(key, off);
  if (tileCache.size > MAX_TILE_CACHE) {
    const oldest = tileCache.keys().next().value;
    tileCache.delete(oldest);
  }
  return off;
}

function ensureTile(tx, tz) {
  const k = tileKey(tx, tz);
  const existing = tileCache.get(k);
  if (existing) return existing;
  if (inFlight.has(k)) return null;

  if (isWorkerAvailable()) {
    inFlight.add(k);
    requestMinimapTile(tx, tz, MINIMAP_TILE_RES, MINIMAP_TILE_WORLD)
      .then(res => {
        inFlight.delete(k);
        storeTileCanvas(k, res.pixels, res.res);
      })
      .catch(() => {
        inFlight.delete(k);
        const pixels = generateMinimapTilePixels(tx, tz, MINIMAP_TILE_RES, MINIMAP_TILE_WORLD);
        storeTileCanvas(k, pixels, MINIMAP_TILE_RES);
      });
    return null;
  }

  const pixels = generateMinimapTilePixels(tx, tz, MINIMAP_TILE_RES, MINIMAP_TILE_WORLD);
  return storeTileCanvas(k, pixels, MINIMAP_TILE_RES);
}

export function renderMinimap() {
  const range = 185;
  const cover = range * 1.45; // covers rotated corners inside circular mask
  const c = miniCtx;
  const W = miniCanvas.width;
  const H = miniCanvas.height;
  const scale = W / (range * 2);

  c.clearRect(0, 0, W, H);
  c.save();
  c.translate(W / 2, H / 2);
  // Heading-up rotation so roads align directly with the rider's view!
  c.rotate(state.yaw);

  const minTX = Math.floor((state.x - cover) / MINIMAP_TILE_WORLD);
  const maxTX = Math.floor((state.x + cover) / MINIMAP_TILE_WORLD);
  const minTZ = Math.floor((state.z - cover) / MINIMAP_TILE_WORLD);
  const maxTZ = Math.floor((state.z + cover) / MINIMAP_TILE_WORLD);
  const drawSize = MINIMAP_TILE_WORLD * scale + 0.75;

  c.imageSmoothingEnabled = true;
  for (let tz = minTZ; tz <= maxTZ; tz++) {
    for (let tx = minTX; tx <= maxTX; tx++) {
      const tile = ensureTile(tx, tz);
      if (!tile) continue;
      const dx = (tx * MINIMAP_TILE_WORLD - state.x) * scale;
      const dz = (tz * MINIMAP_TILE_WORLD - state.z) * scale;
      c.drawImage(tile, dx, dz, drawSize, drawSize);
    }
  }

  // Landmarks pins on minimap
  for (const lm of LANDMARKS) {
    if (lm.id === 'valley') continue;
    const lx = ((lm.x - state.x) / (range * 2)) * W;
    const lz = ((lm.z - state.z) / (range * 2)) * H;
    if (Math.hypot(lx, lz) < W * 0.44) {
      c.fillStyle = lm.found ? '#6ee7b7' : '#ffd085';
      c.beginPath(); c.arc(lx, lz, 6, 0, TAU); c.fill();
      c.strokeStyle = '#0c1216'; c.lineWidth = 2; c.stroke();
    }
  }
  c.restore();

  // Player directional arrow
  c.save();
  c.translate(W / 2, H / 2);
  c.fillStyle = '#ffffff';
  c.strokeStyle = '#0f172a';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(0, -13); c.lineTo(9, 10); c.lineTo(0, 5); c.lineTo(-9, 10); c.closePath();
  c.fill(); c.stroke();
  c.restore();
}
