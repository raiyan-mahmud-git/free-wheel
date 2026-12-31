import { state, capturePrevState } from './core/state.js';
import { initInput, isDragging } from './core/input.js';
import { createQualityController, loadSavedQualityMode, saveQualityMode } from './core/quality.js';
import { initGL } from './render/gl.js';
import { createRenderer } from './render/renderer.js';
import { ensureImmediateChunks, updateChunkStreaming, setChunkStreamConfig } from './world/chunks.js';
import { stepPhysics } from './game/physics.js';
import { updateHUD } from './ui/hud.js';
import { initMenus } from './ui/menus.js';
import { toggleDebug, recordFrameAndUpdateDebug } from './ui/debug.js';
import { audio } from './audio/audio.js';

const { canvas, gl } = initGL('glcanvas', 'fallback');
const fxCanvas = document.getElementById('fxcanvas');

let currentRenderScale = 1.0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2) * currentRenderScale;
  const w = Math.max(1, Math.floor(window.innerWidth * dpr));
  const h = Math.max(1, Math.floor(window.innerHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    fxCanvas.width = window.innerWidth;
    fxCanvas.height = window.innerHeight;
    gl.viewport(0, 0, w, h);
  }
}

function syncQualityButtons(mode) {
  document.querySelectorAll('.q-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.quality === mode);
  });
}

const quality = createQualityController({
  initialMode: loadSavedQualityMode(),
  onChange: (mode, preset) => {
    currentRenderScale = preset.renderScale;
    setChunkStreamConfig({
      viewRadius: preset.viewRadius,
      propDensity: preset.propDensity,
      lodNearDist: preset.lodNearDist,
    });
    resize();
    syncQualityButtons(mode);
  },
});

{
  const initPreset = quality.getPreset();
  currentRenderScale = initPreset.renderScale;
  setChunkStreamConfig({
    viewRadius: initPreset.viewRadius,
    propDensity: initPreset.propDensity,
    lodNearDist: initPreset.lodNearDist,
  });
  syncQualityButtons(quality.getMode());
}

document.querySelectorAll('.q-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.quality;
    saveQualityMode(mode);
    quality.setMode(mode);
  });
});

window.addEventListener('resize', resize);
resize();

document.addEventListener('visibilitychange', () => {
  if (document.hidden) audio.silence();
});

const actions = initMenus({
  canvas,
  ensureChunks: () => ensureImmediateChunks(gl, state.x, state.z),
});

initInput(canvas, { ...actions, toggleDebug });

// Initialize renderer (and shared terrain/prop GPU buffers) before uploading initial chunks
const renderScene = createRenderer(gl, canvas, state);
ensureImmediateChunks(gl, state.x, state.z);

let lastTime = performance.now();
let accum = 0;

function render(now) {
  requestAnimationFrame(render);
  const frameMs = now - lastTime;
  const rawDt = Math.min(frameMs / 1000, 0.05);
  lastTime = now;
  const tSec = now * 0.001;

  // Fixed-step physics accumulator with previous-state capture for interpolation
  const fixedDt = 1 / 60;
  accum += rawDt;
  while (accum >= fixedDt) {
    capturePrevState(state);
    stepPhysics(fixedDt, {
      isDragging,
      isPointerLocked: () => document.pointerLockElement === canvas,
      showToast: actions.showToast,
    });
    accum -= fixedDt;
  }

  const alpha = accum / fixedDt;
  updateChunkStreaming(gl, state.x, state.z);
  renderScene(now, tSec, alpha);
  updateHUD(now);
  if (state.started && !state.mapOpen) quality.update(frameMs, now);
  recordFrameAndUpdateDebug(now, frameMs, quality.getLabel());
}

requestAnimationFrame(render);
