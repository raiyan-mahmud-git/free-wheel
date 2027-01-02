import { DEG, mod } from '../core/math.js';
import { SURF_META } from '../world/terrain.js';
import { chunks } from '../world/chunks.js';
import { state } from '../core/state.js';

const WINDOW_MS = 2000;
const samples = []; // { t, ms }
let enabled = false;
let lastDraw = 0;

export function isDebugVisible() {
  return enabled;
}

export function toggleDebug() {
  enabled = !enabled;
  const el = document.getElementById('debug-overlay');
  if (el) el.classList.toggle('open', enabled);
  if (enabled) lastDraw = 0;
  return enabled;
}

export function recordFrameAndUpdateDebug(now, frameMs, qualityLabel = '') {
  samples.push({ t: now, ms: frameMs });
  const cutoff = now - WINDOW_MS;
  while (samples.length && samples[0].t < cutoff) {
    samples.shift();
  }

  if (!enabled || now - lastDraw < 100) return;
  lastDraw = now;

  const el = document.getElementById('debug-overlay');
  if (!el) return;

  let sumMs = 0;
  let worstMs = 0;
  for (let i = 0; i < samples.length; i++) {
    const ms = samples[i].ms;
    sumMs += ms;
    if (ms > worstMs) worstMs = ms;
  }
  const avgMs = samples.length ? sumMs / samples.length : 0;
  const fps = avgMs > 0 ? 1000 / avgMs : 0;
  const headingDeg = mod(-state.yaw / DEG, 360);
  const speedKmh = Math.max(0, state.speed * 3.6);
  const surfName = (SURF_META[state.surface] && SURF_META[state.surface].name) || String(state.surface);

  el.textContent =
    `FPS:    ${fps.toFixed(1)}\n` +
    `Worst:  ${worstMs.toFixed(1)} ms (2s)\n` +
    `Chunks: ${chunks.size}\n` +
    (qualityLabel ? `Qual:   ${qualityLabel}\n` : '') +
    `Pos:    ${state.x.toFixed(1)}, ${state.y.toFixed(1)}, ${state.z.toFixed(1)}\n` +
    `Head:   ${headingDeg.toFixed(0)} deg\n` +
    `Speed:  ${speedKmh.toFixed(1)} km/h (${state.speed.toFixed(1)} m/s)\n` +
    `Cad:    ${Math.round(state.cadence)} rpm  Cam: ${state.cameraMode}\n` +
    `Surf:   ${surfName}${state.skid > 0.1 ? ' (SKID)' : ''}`;
}
