import { TAU } from '../core/math.js';
import { LANDMARKS } from '../world/landmarks.js';
import { state } from '../core/state.js';
import { terrainMapColor } from './minimap.js';

const worldCanvas = document.getElementById('worldmap-canvas');
const worldCtx = worldCanvas.getContext('2d');

export function renderWorldMap() {
  const c = worldCtx;
  const W = worldCanvas.width, H = worldCanvas.height;
  const range = 900;
  const res = 260;
  const off = document.createElement('canvas');
  off.width = res; off.height = res;
  const oc = off.getContext('2d');
  const img = oc.createImageData(res, res);
  const d = img.data;
  for (let py = 0; py < res; py++) {
    const wz = state.z + ((py / res) - 0.5) * range * 2;
    for (let px = 0; px < res; px++) {
      const wx = state.x + ((px / res) - 0.5) * range * 2;
      const [r, g, b] = terrainMapColor(wx, wz);
      const i = (py * res + px) * 4;
      d[i] = r; d[i+1] = g; d[i+2] = b; d[i+3] = 255;
    }
  }
  oc.putImageData(img, 0, 0);
  c.imageSmoothingEnabled = true;
  c.drawImage(off, 0, 0, W, H);

  // Subtle coordinate grid
  c.strokeStyle = 'rgba(255,255,255,0.08)';
  c.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    c.beginPath(); c.moveTo(W*i/4, 0); c.lineTo(W*i/4, H); c.stroke();
    c.beginPath(); c.moveTo(0, H*i/4); c.lineTo(W, H*i/4); c.stroke();
  }

  // De-overlap label vertical offsets for close lakeside landmarks
  const labelOffsets = {
    valley:   { dx: 0, dy: 24 },
    overlook: { dx: 18, dy: -14 },
    bridge:   { dx: 26, dy: 18 },
    mill:     { dx: -12, dy: -14 },
    summit:   { dx: 0, dy: -14 },
    bay:      { dx: 0, dy: 19 },
    grove:    { dx: -14, dy: -14 },
  };

  // Landmarks
  for (const lm of LANDMARKS) {
    const px = W * 0.5 + ((lm.x - state.x) / (range * 2)) * W;
    const py = H * 0.5 + ((lm.z - state.z) / (range * 2)) * H;
    if (px < -10 || px > W + 10 || py < -10 || py > H + 10) continue;
    c.fillStyle = lm.found ? '#6ee7b7' : '#ffd085';
    c.strokeStyle = '#10181f'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(px, py, 6.5, 0, TAU); c.fill(); c.stroke();
    const o = labelOffsets[lm.id] || { dx: 0, dy: -13 };
    c.font = '700 11px system-ui, sans-serif';
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.lineWidth = 3.5;
    c.strokeStyle = 'rgba(10,16,22,0.88)';
    c.strokeText(lm.name, px + o.dx, py + o.dy);
    c.fillText(lm.name, px + o.dx, py + o.dy);
  }

  // Player arrow
  c.save();
  c.translate(W/2, H/2);
  c.rotate(-state.yaw);
  c.fillStyle = '#ff6b3d';
  c.strokeStyle = '#fff'; c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(0, -13); c.lineTo(9, 9); c.lineTo(0, 4.5); c.lineTo(-9, 9); c.closePath();
  c.fill(); c.stroke();
  c.restore();
}

export function updateMapStats({ onTeleport }) {
  document.getElementById('m-dist').textContent = `${(state.distance / 1000).toFixed(2)} km`;
  document.getElementById('m-top').textContent = `${Math.round(state.topSpeed)} km/h`;
  document.getElementById('m-air').textContent = `${state.bestAir.toFixed(2)} s`;
  const foundCount = LANDMARKS.filter(l => l.found && l.id !== 'valley').length;
  document.getElementById('m-found').textContent = `${foundCount} / ${LANDMARKS.length - 1}`;
  document.getElementById('m-gates').textContent = String(state.gatesPassed);

  const list = document.getElementById('landmark-list');
  list.innerHTML = '';
  for (const lm of LANDMARKS) {
    const b = document.createElement('button');
    b.className = 'lm-item' + (lm.found ? ' found' : '');
    const distM = Math.round(Math.hypot(lm.x - state.x, lm.z - state.z));
    b.innerHTML = `<span style="display:flex;align-items:center;gap:6px;min-width:0"><span class="lm-dot"></span><span style="white-space:nowrap">${lm.name}</span></span><span style="opacity:.65;font-family:var(--font-mono)">${distM}m</span>`;
    b.addEventListener('click', () => {
      onTeleport(lm.x, lm.z, lm.name);
    });
    list.appendChild(b);
  }
}

export function initWorldMap({ onTeleport }) {
  // World map click teleport
  worldCanvas.addEventListener('click', e => {
    const rect = e.target.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width;
    const v = (e.clientY - rect.top) / rect.height;
    const range = 900;
    const wx = state.x + (u - 0.5) * range * 2;
    const wz = state.z + (v - 0.5) * range * 2;
    onTeleport(wx, wz, 'Teleported');
  });
}
