import { clamp } from '../core/math.js';
import { findNearestRoad, getRoadHeadingYaw } from '../world/roads.js';
import { SEA_LEVEL, sampleHeight } from '../world/terrain.js';
import { TIME_PRESETS, timeState, state, capturePrevState } from '../core/state.js';
import { audio } from '../audio/audio.js';
import { showToast, setHint } from './hud.js';
import { renderWorldMap, updateMapStats, initWorldMap } from './worldmap.js';

export function initMenus({ canvas, ensureChunks }) {
  function togglePointerLock() {
    try {
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      else if (canvas.requestPointerLock) canvas.requestPointerLock();
    } catch (_) {}
  }

  function shiftGear(dir) {
    const ng = clamp(state.gear + dir, 1, 8);
    if (ng !== state.gear) {
      state.gear = ng;
      state.autoGear = false;
      audio.shift();
    }
  }

  function ringBell() {
    audio.init();
    audio.bell();
    state.bellAnim = 1.0;
  }

  function toggleLight() {
    state.lightOn = !state.lightOn;
    document.getElementById('btn-light').classList.toggle('active', state.lightOn);
    showToast(state.lightOn ? 'Headlamp ON' : 'Headlamp OFF', 'Press L to toggle');
  }

  function cycleTime() {
    timeState.presetIdx = (timeState.presetIdx + 1) % TIME_PRESETS.length;
    const p = TIME_PRESETS[timeState.presetIdx];
    state.timeOfDay = p.t;
    document.getElementById('time-label').textContent = p.name;
    // Auto-toggle headlamp on for Night, off for bright daytime presets
    if (p.name === 'Night' && !state.lightOn) {
      state.lightOn = true;
      document.getElementById('btn-light').classList.add('active');
      showToast('Nightfall', 'Headlamp switched ON');
    } else if ((p.name === 'Morning' || p.name === 'Midday' || p.name === 'Dawn') && state.lightOn) {
      state.lightOn = false;
      document.getElementById('btn-light').classList.remove('active');
      showToast(p.name, 'Headlamp switched OFF');
    } else {
      showToast(p.name, 'Time of Day');
    }
  }

  function teleportTo(tx, tz, label = null) {
    const y = sampleHeight(tx, tz);
    state.x = tx; state.z = tz; state.y = Math.max(y, SEA_LEVEL - 0.1);
    const road = findNearestRoad(tx, tz);
    state.yaw = getRoadHeadingYaw(road.x, road.z);
    state.speed = 0; state.vy = 0; state.grounded = true; state.lean = 0;
    state.lookYaw = 0; state.lookPitch = -0.05;
    capturePrevState(state);
    ensureChunks();
    if (label) showToast(label, 'Fast Travel');
  }

  function teleportNearestRoad() {
    const r = findNearestRoad(state.x, state.z);
    teleportTo(r.x, r.z, 'Returned to Road');
  }

  function onMapTeleport(tx, tz, label) {
    teleportTo(tx, tz, label);
    toggleMap(false);
  }

  function toggleMap(force) {
    state.mapOpen = force !== undefined ? force : !state.mapOpen;
    document.getElementById('map-modal').classList.toggle('open', state.mapOpen);
    if (state.mapOpen) {
      audio.silence();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      renderWorldMap();
      updateMapStats({ onTeleport: onMapTeleport });
    }
  }

  function toggleHelp(force) {
    state.helpOpen = force !== undefined ? force : !state.helpOpen;
    document.getElementById('help-modal').classList.toggle('open', state.helpOpen);
  }

  function toggleCamera() {
    state.cameraMode = state.cameraMode === 'fp' ? 'chase' : 'fp';
    showToast(state.cameraMode === 'chase' ? 'Chase Camera' : 'First-Person Camera', 'Press V to switch');
  }

  function startRide() {
    audio.init();
    state.started = true;
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('hud').classList.add('visible');
    document.getElementById('touch-controls').classList.add('active');
    setHint('W to pedal · A/D to steer · Shift sprint · Space hop · M world map');
    setTimeout(() => setHint(''), 7000);
  }

  // Wire UI buttons
  document.getElementById('btn-start').addEventListener('click', startRide);
  document.getElementById('btn-time').addEventListener('click', () => { audio.init(); cycleTime(); });
  document.getElementById('btn-light').addEventListener('click', () => { audio.init(); toggleLight(); });
  document.getElementById('btn-bell').addEventListener('click', ringBell);
  document.getElementById('btn-map').addEventListener('click', () => toggleMap());
  document.getElementById('minimap-wrap').addEventListener('click', () => toggleMap());
  document.getElementById('btn-map-close').addEventListener('click', () => toggleMap(false));
  document.getElementById('btn-tp-road').addEventListener('click', () => { teleportNearestRoad(); toggleMap(false); });
  document.getElementById('btn-help').addEventListener('click', () => toggleHelp());
  document.getElementById('btn-sound').addEventListener('click', () => {
    audio.init();
    const next = !audio.enabled;
    audio.setEnabled(next);
    document.getElementById('btn-sound').classList.toggle('active', next);
    document.getElementById('icon-sound-on').style.display = next ? 'block' : 'none';
    document.getElementById('icon-sound-off').style.display = next ? 'none' : 'block';
  });

  initWorldMap({ onTeleport: onMapTeleport });

  return {
    startRide,
    toggleMap,
    toggleHelp,
    toggleCamera,
    ringBell,
    toggleLight,
    cycleTime,
    shiftGear,
    togglePointerLock,
    teleportTo,
    teleportNearestRoad,
    showToast,
    onDirectGear: () => audio.shift(),
  };
}
