import { clamp } from '../core/math.js';
import { state } from './state.js';

export const keys = {};
let dragging = false;
let touchLookId = null;
let hopNeedsRelease = false;
let lastMX = 0;
let lastMY = 0;

export function isDragging() {
  return dragging;
}

export function isTouchLooking() {
  return touchLookId !== null;
}

export function initInput(canvas, actions) {
  window.addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'F3', 'F4'].includes(e.code)) e.preventDefault();
    if (e.code === 'Space' && hopNeedsRelease) return;
    keys[e.code] = true;
    if (!e.repeat) handleKeyTap(e.code, actions);
  });
  window.addEventListener('keyup', e => {
    if (e.code === 'Space') hopNeedsRelease = false;
    keys[e.code] = false;
  });
  window.addEventListener('blur', () => {
    hopNeedsRelease = false;
    for (const k in keys) keys[k] = false;
  });

  // Mouse look (supports smooth drag AND optional pointer lock!)
  canvas.addEventListener('mousedown', e => {
    if (!state.started || state.mapOpen) return;
    dragging = true;
    lastMX = e.clientX; lastMY = e.clientY;
  });
  window.addEventListener('mouseup', () => { dragging = false; });
  window.addEventListener('mousemove', e => {
    if (!state.started || state.mapOpen) return;
    if (document.pointerLockElement === canvas) {
      state.lookYaw = clamp(state.lookYaw - e.movementX * 0.0028, -1.65, 1.65);
      state.lookPitch = clamp(state.lookPitch - e.movementY * 0.0024, -0.78, 0.65);
    } else if (dragging) {
      const dx = e.clientX - lastMX;
      const dy = e.clientY - lastMY;
      lastMX = e.clientX; lastMY = e.clientY;
      state.lookYaw = clamp(state.lookYaw - dx * 0.0042, -1.65, 1.65);
      state.lookPitch = clamp(state.lookPitch - dy * 0.0036, -0.78, 0.65);
    }
  });
  canvas.addEventListener('wheel', e => {
    if (!state.started || state.mapOpen) return;
    actions.shiftGear(e.deltaY < 0 ? 1 : -1);
  }, { passive: true });

  // Touch free-look on canvas & virtual buttons
  let lastTX = 0;
  let lastTY = 0;
  canvas.addEventListener('touchstart', e => {
    if (!state.started || state.mapOpen) return;
    if (e.changedTouches.length) {
      const t = e.changedTouches[0];
      touchLookId = t.identifier; lastTX = t.clientX; lastTY = t.clientY;
    }
  }, { passive: true });
  canvas.addEventListener('touchmove', e => {
    if (touchLookId === null) return;
    for (const t of e.changedTouches) {
      if (t.identifier === touchLookId) {
        state.lookYaw = clamp(state.lookYaw - (t.clientX - lastTX) * 0.005, -1.6, 1.6);
        state.lookPitch = clamp(state.lookPitch - (t.clientY - lastTY) * 0.004, -0.72, 0.6);
        lastTX = t.clientX; lastTY = t.clientY;
      }
    }
  }, { passive: true });
  const endTouchLook = e => {
    for (const t of e.changedTouches) if (t.identifier === touchLookId) touchLookId = null;
  };
  canvas.addEventListener('touchend', endTouchLook);
  canvas.addEventListener('touchcancel', endTouchLook);

  document.querySelectorAll('.t-btn').forEach(btn => {
    const k = btn.dataset.key;
    const action = btn.dataset.action;
    if (action) {
      const fire = e => {
        e.preventDefault();
        btn.classList.add('pressed');
        if (action === 'gear-down') actions.shiftGear(-1);
        else if (action === 'gear-up') actions.shiftGear(1);
        else if (action === 'camera' && actions.toggleCamera) actions.toggleCamera();
      };
      const release = e => { e.preventDefault(); btn.classList.remove('pressed'); };
      btn.addEventListener('touchstart', fire, { passive: false });
      btn.addEventListener('touchend', release, { passive: false });
      btn.addEventListener('touchcancel', release, { passive: false });
      btn.addEventListener('mousedown', fire);
      btn.addEventListener('mouseup', release);
      btn.addEventListener('mouseleave', release);
      return;
    }
    const down = e => { e.preventDefault(); keys[k] = true; btn.classList.add('pressed'); };
    const up = e => { e.preventDefault(); keys[k] = false; btn.classList.remove('pressed'); };
    btn.addEventListener('touchstart', down, { passive: false });
    btn.addEventListener('touchend', up, { passive: false });
    btn.addEventListener('touchcancel', up, { passive: false });
    btn.addEventListener('mousedown', down);
    btn.addEventListener('mouseup', up);
    btn.addEventListener('mouseleave', up);
  });
}

function handleKeyTap(code, actions) {
  if (code === 'F3' && actions.toggleDebug) { actions.toggleDebug(); return; }
  if (code === 'F4' && actions.toggleTuning) { actions.toggleTuning(); return; }
  if (!state.started) {
    if (code === 'Enter' || code === 'Space') {
      if (code === 'Space') {
        keys['Space'] = false;
        hopNeedsRelease = true;
      }
      actions.startRide();
    }
    return;
  }
  if (code === 'KeyM') { actions.toggleMap(); return; }
  if (code === 'Escape' && state.mapOpen) { actions.toggleMap(false); return; }
  if (code === 'KeyV' && actions.toggleCamera) { actions.toggleCamera(); return; }
  if (code === 'KeyB') { actions.ringBell(); return; }
  if (code === 'KeyL') { actions.toggleLight(); return; }
  if (code === 'KeyT') { actions.cycleTime(); return; }
  if (code === 'KeyQ') { actions.shiftGear(-1); return; }
  if (code === 'KeyE') { actions.shiftGear(1); return; }
  if (code === 'KeyG') {
    state.autoGear = !state.autoGear;
    actions.showToast(state.autoGear ? 'Auto-Shift ON' : 'Manual Gears', 'Press Q / E to shift');
    return;
  }
  if (code === 'KeyR') { state.lookYaw = 0; state.lookPitch = -0.05; return; }
  if (code === 'KeyF') { actions.togglePointerLock(); return; }
  if (code === 'Backspace') { actions.teleportNearestRoad(); return; }
  if (code === 'Slash') { actions.toggleHelp(); return; }
  if (code.startsWith('Digit')) {
    const g = parseInt(code.slice(5), 10);
    if (g >= 1 && g <= 8) { state.autoGear = false; state.gear = g; actions.onDirectGear(); }
  }
}
