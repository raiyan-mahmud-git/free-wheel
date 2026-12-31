import { TAU } from '../core/math.js';
import { LANDMARKS } from '../world/landmarks.js';
import { state } from '../core/state.js';
import { generateWorldMapPixels } from '../world/mapData.js';
import { isWorkerAvailable, requestWorldMap } from '../world/workerClient.js';

const worldCanvas = document.getElementById('worldmap-canvas');
const worldCtx = worldCanvas.getContext('2d');

const MAP_RANGE = 900;
const MAP_RES = 260;
const CACHE_SNAP = 120; // snap center so reopening nearby hits cache instantly
const MAX_CACHE = 12;

const mapCache = new Map();
let mapRequestSeq = 0;
let lastMapCenter = { x: state.x, z: state.z };
let loading = false;

const labelOffsets = {
  valley:   { dx: 0, dy: 24 },
  overlook: { dx: 18, dy: -14 },
  bridge:   { dx: 26, dy: 18 },
  mill:     { dx: -12, dy: -14 },
  summit:   { dx: 0, dy: -14 },
  bay:      { dx: 0, dy: 19 },
  grove:    { dx: -14, dy: -14 },
};

function makeTileCanvas(pixels, res) {
  const off = document.createElement('canvas');
  off.width = res;
  off.height = res;
  const oc = off.getContext('2d');
  const img = new ImageData(pixels, res, res);
  oc.putImageData(img, 0, 0);
  return off;
}

function storeCache(key, canvas) {
  if (mapCache.has(key)) mapCache.delete(key);
  mapCache.set(key, canvas);
  if (mapCache.size > MAX_CACHE) {
    const oldest = mapCache.keys().next().value;
    mapCache.delete(oldest);
  }
}

function drawOverlays(centerX, centerZ) {
  const c = worldCtx;
  const W = worldCanvas.width;
  const H = worldCanvas.height;

  // Subtle coordinate grid
  c.strokeStyle = 'rgba(255,255,255,0.08)';
  c.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    c.beginPath(); c.moveTo(W * i / 4, 0); c.lineTo(W * i / 4, H); c.stroke();
    c.beginPath(); c.moveTo(0, H * i / 4); c.lineTo(W, H * i / 4); c.stroke();
  }

  // Landmarks
  for (const lm of LANDMARKS) {
    const px = W * 0.5 + ((lm.x - centerX) / (MAP_RANGE * 2)) * W;
    const py = H * 0.5 + ((lm.z - centerZ) / (MAP_RANGE * 2)) * H;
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

  // Player arrow (positioned relative to snapped map center)
  const ux = W * 0.5 + ((state.x - centerX) / (MAP_RANGE * 2)) * W;
  const uy = H * 0.5 + ((state.z - centerZ) / (MAP_RANGE * 2)) * H;
  c.save();
  c.translate(ux, uy);
  c.rotate(-state.yaw);
  c.fillStyle = '#ff6b3d';
  c.strokeStyle = '#fff'; c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(0, -13); c.lineTo(9, 9); c.lineTo(0, 4.5); c.lineTo(-9, 9); c.closePath();
  c.fill(); c.stroke();
  c.restore();

  if (loading) {
    c.save();
    c.fillStyle = 'rgba(10, 16, 22, 0.72)';
    c.fillRect(W * 0.5 - 68, H * 0.5 - 18, 136, 36);
    c.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    c.strokeRect(W * 0.5 - 68, H * 0.5 - 18, 136, 36);
    c.fillStyle = '#f8fafc';
    c.font = '600 12px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('Generating map…', W * 0.5, H * 0.5);
    c.restore();
  }
}

export function renderWorldMap() {
  const c = worldCtx;
  const W = worldCanvas.width;
  const H = worldCanvas.height;
  const cx = Math.round(state.x / CACHE_SNAP) * CACHE_SNAP;
  const cz = Math.round(state.z / CACHE_SNAP) * CACHE_SNAP;
  lastMapCenter = { x: cx, z: cz };
  const key = `${cx},${cz},${MAP_RANGE},${MAP_RES}`;

  const cached = mapCache.get(key);
  if (cached) {
    loading = false;
    c.imageSmoothingEnabled = true;
    c.clearRect(0, 0, W, H);
    c.drawImage(cached, 0, 0, W, H);
    drawOverlays(cx, cz);
    return;
  }

  // Non-blocking loading state while worker builds map off the main thread
  loading = true;
  c.fillStyle = '#14222c';
  c.fillRect(0, 0, W, H);
  drawOverlays(cx, cz);

  const seq = ++mapRequestSeq;
  if (isWorkerAvailable()) {
    requestWorldMap(cx, cz, MAP_RANGE, MAP_RES)
      .then(res => {
        const tile = makeTileCanvas(res.pixels, res.res);
        storeCache(key, tile);
        if (seq !== mapRequestSeq || !state.mapOpen) return;
        loading = false;
        c.imageSmoothingEnabled = true;
        c.clearRect(0, 0, W, H);
        c.drawImage(tile, 0, 0, W, H);
        drawOverlays(cx, cz);
      })
      .catch(() => {
        if (seq !== mapRequestSeq) return;
        const pixels = generateWorldMapPixels(cx, cz, MAP_RANGE, MAP_RES);
        const tile = makeTileCanvas(pixels, MAP_RES);
        storeCache(key, tile);
        loading = false;
        if (!state.mapOpen) return;
        c.imageSmoothingEnabled = true;
        c.clearRect(0, 0, W, H);
        c.drawImage(tile, 0, 0, W, H);
        drawOverlays(cx, cz);
      });
  } else {
    const pixels = generateWorldMapPixels(cx, cz, MAP_RANGE, MAP_RES);
    const tile = makeTileCanvas(pixels, MAP_RES);
    storeCache(key, tile);
    loading = false;
    c.imageSmoothingEnabled = true;
    c.clearRect(0, 0, W, H);
    c.drawImage(tile, 0, 0, W, H);
    drawOverlays(cx, cz);
  }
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
  // World map click teleport (uses the displayed map center so click matches visuals)
  worldCanvas.addEventListener('click', e => {
    const rect = e.target.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width;
    const v = (e.clientY - rect.top) / rect.height;
    const wx = lastMapCenter.x + (u - 0.5) * MAP_RANGE * 2;
    const wz = lastMapCenter.z + (v - 0.5) * MAP_RANGE * 2;
    onTeleport(wx, wz, 'Teleported');
  });
}
