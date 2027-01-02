import { TUNING, TUNING_SLIDERS, resetTuning } from '../game/tuning.js';
import { state } from '../core/state.js';

const MOTION_STORAGE_KEY = 'freewheel.reducedMotion';

export function loadSavedReducedMotion() {
  try {
    const saved = localStorage.getItem(MOTION_STORAGE_KEY);
    if (saved === '1') return true;
    if (saved === '0') return false;
  } catch (_) {}
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

export function saveReducedMotion(on) {
  try {
    localStorage.setItem(MOTION_STORAGE_KEY, on ? '1' : '0');
  } catch (_) {}
}

export function initTuningPanel() {
  const panel = document.getElementById('tuning-panel');
  const body = document.getElementById('tuning-body');
  const resetBtn = document.getElementById('btn-tuning-reset');
  const closeBtn = document.getElementById('btn-tuning-close');
  const motionCheck = document.getElementById('chk-reduced-motion');
  const sliderRefs = [];

  function formatVal(val, step) {
    if (step < 0.001) return val.toFixed(4);
    if (step < 0.01) return val.toFixed(3);
    if (step < 0.1) return val.toFixed(2);
    if (step < 1) return val.toFixed(1);
    return String(Math.round(val));
  }

  function renderSliders() {
    if (!body) return;
    body.innerHTML = '';
    sliderRefs.length = 0;
    let lastGroup = '';

    for (const spec of TUNING_SLIDERS) {
      if (spec.group !== lastGroup) {
        lastGroup = spec.group;
        const h = document.createElement('div');
        h.className = 'tuning-group';
        h.textContent = spec.group;
        body.appendChild(h);
      }

      const row = document.createElement('label');
      row.className = 'tuning-row';

      const head = document.createElement('div');
      head.className = 'tuning-row-head';
      const name = document.createElement('span');
      name.textContent = spec.label;
      const valEl = document.createElement('span');
      valEl.className = 'tuning-val';
      const cur = TUNING[spec.section][spec.key];
      valEl.textContent = formatVal(cur, spec.step);
      head.appendChild(name);
      head.appendChild(valEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(spec.min);
      input.max = String(spec.max);
      input.step = String(spec.step);
      input.value = String(cur);
      input.addEventListener('input', () => {
        const next = parseFloat(input.value);
        TUNING[spec.section][spec.key] = next;
        valEl.textContent = formatVal(next, spec.step);
      });

      row.appendChild(head);
      row.appendChild(input);
      body.appendChild(row);
      sliderRefs.push({ spec, input, valEl });
    }
  }

  function syncSliders() {
    for (const ref of sliderRefs) {
      const cur = TUNING[ref.spec.section][ref.spec.key];
      ref.input.value = String(cur);
      ref.valEl.textContent = formatVal(cur, ref.spec.step);
    }
  }

  function toggleTuning(force) {
    state.tuningOpen = force !== undefined ? force : !state.tuningOpen;
    if (panel) panel.classList.toggle('open', state.tuningOpen);
    if (state.tuningOpen) syncSliders();
    return state.tuningOpen;
  }

  function setReducedMotion(on) {
    state.reducedMotion = !!on;
    saveReducedMotion(state.reducedMotion);
    if (motionCheck) motionCheck.checked = state.reducedMotion;
    const helpCheck = document.getElementById('chk-help-reduced-motion');
    if (helpCheck) helpCheck.checked = state.reducedMotion;
  }

  renderSliders();
  setReducedMotion(loadSavedReducedMotion());

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      resetTuning();
      syncSliders();
    });
  }
  if (closeBtn) closeBtn.addEventListener('click', () => toggleTuning(false));
  if (motionCheck) {
    motionCheck.addEventListener('change', () => setReducedMotion(motionCheck.checked));
  }
  const helpCheck = document.getElementById('chk-help-reduced-motion');
  if (helpCheck) {
    helpCheck.addEventListener('change', () => setReducedMotion(helpCheck.checked));
  }

  return { toggleTuning, setReducedMotion };
}
