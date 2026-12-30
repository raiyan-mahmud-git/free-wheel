import { PI, TAU, clamp, wrapAngle } from '../core/math.js';
import { SURF_META } from '../world/terrain.js';
import { LANDMARKS } from '../world/landmarks.js';
import { state } from '../core/state.js';
import { renderMinimap } from './minimap.js';

const fxCanvas = document.getElementById('fxcanvas');
const fxCtx = fxCanvas.getContext('2d');
const compassCanvas = document.getElementById('compass-canvas');
const compassCtx = compassCanvas.getContext('2d');

// Toast & Hint helpers
let toastTimer = null;
export function showToast(title, sub = '') {
  const el = document.getElementById('toast');
  document.getElementById('toast-title').textContent = title;
  document.getElementById('toast-sub').textContent = sub;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

export function setHint(text) {
  const el = document.getElementById('hint-bar');
  if (text) { el.textContent = text; el.classList.add('show'); }
  else el.classList.remove('show');
}

function renderCompass() {
  const c = compassCtx;
  const W = compassCanvas.width, H = compassCanvas.height;
  c.clearRect(0, 0, W, H);
  const heading = -(state.yaw + state.lookYaw);
  const pxPerRad = 155;

  const marks = [
    { a: 0, lbl: 'N' }, { a: PI*0.25, lbl: 'NE' }, { a: PI*0.5, lbl: 'E' }, { a: PI*0.75, lbl: 'SE' },
    { a: PI, lbl: 'S' }, { a: -PI*0.75, lbl: 'SW' }, { a: -PI*0.5, lbl: 'W' }, { a: -PI*0.25, lbl: 'NW' },
  ];
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const m of marks) {
    const rel = wrapAngle(m.a - heading);
    const x = W * 0.5 + rel * pxPerRad;
    if (x < 10 || x > W - 10) continue;
    const isCard = m.lbl.length === 1;
    c.font = isCard ? '800 12px ui-monospace, monospace' : '600 10px ui-monospace, monospace';
    c.fillStyle = m.lbl === 'N' ? '#ffd085' : (isCard ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.52)');
    c.fillText(m.lbl, x, H * 0.54);
  }

  // Subtle diamond markers for undiscovered landmarks!
  for (const lm of LANDMARKS) {
    if (lm.id === 'valley') continue;
    const la = Math.atan2(lm.x - state.x, -(lm.z - state.z));
    const rel = wrapAngle(la - heading);
    const x = W * 0.5 + rel * pxPerRad;
    if (x < 14 || x > W - 14) continue;
    c.fillStyle = lm.found ? '#6ee7b7' : '#ffd085';
    c.beginPath();
    c.moveTo(x, 8); c.lineTo(x + 4, 12); c.lineTo(x, 16); c.lineTo(x - 4, 12); c.closePath();
    c.fill();
  }
}

function renderSpeedLines(speedKmh) {
  const W = fxCanvas.width, H = fxCanvas.height;
  fxCtx.clearRect(0, 0, W, H);
  if (!state.started || speedKmh < 44) return;
  const intensity = clamp((speedKmh - 44) / 48, 0, 1);
  fxCtx.strokeStyle = `rgba(255, 255, 255, ${0.14 * intensity})`;
  fxCtx.lineWidth = 1.5;
  const cx = W * 0.5, cy = H * 0.48;
  const n = Math.floor(14 + intensity * 24);
  const t = performance.now() * 0.015;
  for (let i = 0; i < n; i++) {
    const a = (i * 2.3999 + Math.sin(t * 0.1 + i) * 0.08) % TAU;
    const r0 = Math.min(W, H) * (0.38 + ((i * 19 + t * 4) % 10) * 0.015);
    const r1 = r0 + 50 + intensity * 90;
    fxCtx.beginPath();
    fxCtx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    fxCtx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    fxCtx.stroke();
  }
}

let lastHudUpdate = 0;
export function updateHUD(now) {
  if (!state.started) return;
  const kmh = Math.max(0, state.speed * 3.6);
  renderCompass();
  renderMinimap(now);
  renderSpeedLines(kmh);
  if (now - lastHudUpdate < 70) return;
  lastHudUpdate = now;

  document.getElementById('speed-val').textContent = String(Math.round(kmh));
  document.getElementById('gear-badge').innerHTML = `G${state.gear}${state.autoGear ? ' <span style="opacity:.65;font-size:9px">A</span>' : ''}`;
  const sl = Math.round(state.slope);
  document.getElementById('slope-val').textContent = `${sl > 0 ? '+' : ''}${sl}%`;
  document.getElementById('elev-val').textContent = `${Math.round(state.y)}m`;
  document.getElementById('dist-val').textContent = (state.distance / 1000).toFixed(2);
  document.getElementById('stamina-fill').style.transform = `scaleX(${state.stamina.toFixed(3)})`;
  document.getElementById('biome-name').textContent = state.biome;
  const sm = SURF_META[state.surface];
  document.getElementById('surface-name').textContent = sm.name;
  document.getElementById('surface-dot').style.background = sm.color;
}
