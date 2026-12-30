import { TAU } from '../core/math.js';
import { SEA_LEVEL, SURF, sampleWorld } from '../world/terrain.js';
import { LANDMARKS } from '../world/landmarks.js';
import { state } from '../core/state.js';

const miniCanvas = document.getElementById('minimap-canvas');
const miniCtx = miniCanvas.getContext('2d');

// Pre-allocated offscreen terrain cache for snappy minimap
const miniTile = document.createElement('canvas');
miniTile.width = 96;
miniTile.height = 96;
const miniTileCtx = miniTile.getContext('2d');
let lastMiniCenter = { x: 99999, z: 99999 };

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

export function renderMinimap(now) {
  const range = 185;
  if (Math.hypot(state.x - lastMiniCenter.x, state.z - lastMiniCenter.z) > 8) {
    lastMiniCenter = { x: state.x, z: state.z };
    const img = miniTileCtx.createImageData(96, 96);
    const d = img.data;
    for (let py = 0; py < 96; py++) {
      const wz = state.z + ((py / 96) - 0.5) * range * 2;
      for (let px = 0; px < 96; px++) {
        const wx = state.x + ((px / 96) - 0.5) * range * 2;
        const [r, g, b] = terrainMapColor(wx, wz);
        const i = (py * 96 + px) * 4;
        d[i] = r; d[i+1] = g; d[i+2] = b; d[i+3] = 255;
      }
    }
    miniTileCtx.putImageData(img, 0, 0);
  }

  const c = miniCtx;
  const W = miniCanvas.width, H = miniCanvas.height;
  c.clearRect(0, 0, W, H);
  c.save();
  c.translate(W/2, H/2);
  // Heading-up rotation so roads align directly with the rider's view!
  c.rotate(state.yaw);
  const dx = (lastMiniCenter.x - state.x) / (range * 2) * W;
  const dz = (lastMiniCenter.z - state.z) / (range * 2) * H;
  c.drawImage(miniTile, -W/2 + dx, -H/2 + dz, W, H);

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
  c.translate(W/2, H/2);
  c.fillStyle = '#ffffff';
  c.strokeStyle = '#0f172a';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(0, -13); c.lineTo(9, 10); c.lineTo(0, 5); c.lineTo(-9, 10); c.closePath();
  c.fill(); c.stroke();
  c.restore();
}
