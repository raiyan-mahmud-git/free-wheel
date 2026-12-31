// Quality presets for render scale, view distance, prop density, and LOD distance.
// Auto mode starts at High and lowers quality when sustained frame times stay high.

export const QUALITY_PRESETS = {
  low: {
    id: 'low',
    label: 'Low',
    renderScale: 0.75,
    viewRadius: 3,
    propDensity: 0.5,
    lodNearDist: 1.5,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    renderScale: 1.0,
    viewRadius: 4,
    propDensity: 0.75,
    lodNearDist: 2.5,
  },
  high: {
    id: 'high',
    label: 'High',
    renderScale: 1.0,
    viewRadius: 5,
    propDensity: 1.0,
    lodNearDist: 3.5,
  },
};

export const QUALITY_MODES = ['auto', 'low', 'medium', 'high'];
const AUTO_TIERS = ['high', 'medium', 'low'];
const STORAGE_KEY = 'freewheel.qualityMode';

const DOWNGRADE_MS = 22.0;    // sustained >22ms avg (<~45 FPS) lowers tier
const DOWNGRADE_HOLD = 2500;  // wait 2.5s before stepping down
const UPGRADE_MS = 12.0;      // sustained <12ms avg (>~83 FPS) recovers tier
const UPGRADE_HOLD = 7000;    // wait 7s before stepping back up
const WARMUP_MS = 3000;       // ignore initial startup burst

export function createQualityController({ initialMode = 'auto', onChange = null } = {}) {
  let mode = QUALITY_MODES.includes(initialMode) ? initialMode : 'auto';
  let autoTierIdx = 0; // starts at 'high'
  let smoothMs = 16.6;
  let highSince = 0;
  let lowSince = 0;
  let startTime = 0;

  function getEffectiveKey() {
    return mode === 'auto' ? AUTO_TIERS[autoTierIdx] : mode;
  }

  function getPreset() {
    return QUALITY_PRESETS[getEffectiveKey()];
  }

  function notify() {
    if (onChange) onChange(mode, getPreset());
  }

  function setMode(nextMode) {
    if (!QUALITY_MODES.includes(nextMode)) return getPreset();
    mode = nextMode;
    highSince = 0;
    lowSince = 0;
    if (mode === 'auto') autoTierIdx = 0;
    notify();
    return getPreset();
  }

  function update(frameMs, now) {
    if (startTime === 0) startTime = now;
    if (mode !== 'auto') return false;
    // Ignore huge outlier pauses (e.g. tab switch)
    if (frameMs <= 0 || frameMs > 250) return false;
    if (now - startTime < WARMUP_MS) return false;

    smoothMs += (frameMs - smoothMs) * 0.08;

    if (smoothMs > DOWNGRADE_MS && autoTierIdx < AUTO_TIERS.length - 1) {
      lowSince = 0;
      if (highSince === 0) highSince = now;
      if (now - highSince >= DOWNGRADE_HOLD) {
        autoTierIdx++;
        highSince = 0;
        notify();
        return true;
      }
    } else if (smoothMs < UPGRADE_MS && autoTierIdx > 0) {
      highSince = 0;
      if (lowSince === 0) lowSince = now;
      if (now - lowSince >= UPGRADE_HOLD) {
        autoTierIdx--;
        lowSince = 0;
        notify();
        return true;
      }
    } else {
      highSince = 0;
      lowSince = 0;
    }
    return false;
  }

  function getLabel() {
    const p = getPreset();
    return mode === 'auto' ? `Auto (${p.label})` : p.label;
  }

  return {
    getMode: () => mode,
    getEffectiveKey,
    getPreset,
    getLabel,
    setMode,
    update,
  };
}

export function loadSavedQualityMode() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return QUALITY_MODES.includes(v) ? v : 'auto';
  } catch (_) {
    return 'auto';
  }
}

export function saveQualityMode(mode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch (_) {}
}
