import { DEFAULT_CALIBRATION, isValidCalibration } from './depth.js';
import { PALETTE_KEYS } from './palettes.js';

export const BRUSHES = ['dust', 'filaments', 'geometric'];
export const FILTERS = ['glow', 'pixel', 'ascii'];
export const DEPTH_MODES = ['auto', 'manual'];
/** Where z comes from: the estimated distance to the camera, or nothing (a flat plane). */
export const DEPTH_SOURCES = ['camera', 'flat'];
/** Which way the drawing drifts over time ("time as a dimension"). */
export const FLOWS = ['off', 'up', 'side', 'back'];

/** Allowed range for each slider setting. */
export const RANGES = {
  brushSize: { min: 0.5, max: 2, step: 0.1 },
  pixelSize: { min: 2, max: 12, step: 1 },
  asciiSize: { min: 6, max: 20, step: 1 },
  flowSpeed: { min: 0.2, max: 4, step: 0.1 },
};

const STORAGE_KEY = 'air-draw-3d:settings';

export function defaultSettings() {
  return {
    sources: { hands: true, face: false, body: false },
    hands: { Left: true, Right: true },
    points: {
      hands: { thumb: false, index: true, middle: false, ring: false, pinky: false },
      face: { nose: true, eyes: false, mouth: false, chin: false },
      body: { head: false, wrists: true, elbows: false, knees: false, ankles: false },
    },
    brush: 'dust',
    brushSize: 1,
    depthFrom: 'camera',
    flow: 'off',
    flowSpeed: 1,
    echo: false, // stamp copies of the whole skeleton while drawing
    palette: 'laser',
    filter: 'glow',
    pixelSize: 5,
    asciiSize: 10,
    // handheld: a little camera shake, like filming by hand (shown in 8 · Camera).
    view: { skeleton: true, labels: true, camera: true, stage: true, guides: true, autoRotate: false, handheld: false },
    // 'auto' learns the depth range while you draw; 'manual' uses `calibration` (hands only).
    depthMode: 'auto',
    calibration: { ...DEFAULT_CALIBRATION },
  };
}

/**
 * Copy every boolean from `stored` into `target`, but only where `target`
 * (the defaults) already has a boolean. Unknown keys and wrong types are
 * ignored, which keeps the shape of the settings fixed.
 */
function copyBooleans(target, stored) {
  if (!stored || typeof stored !== 'object') return;
  for (const [key, value] of Object.entries(target)) {
    if (typeof value === 'boolean') {
      if (typeof stored[key] === 'boolean') target[key] = stored[key];
    } else if (value && typeof value === 'object') {
      copyBooleans(value, stored[key]);
    }
  }
}

function inRange(value, { min, max }) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

/**
 * Build settings from a stored JSON string. Anything missing, of the wrong
 * type or out of range falls back to the default, so an old or corrupted
 * save can never break the app.
 */
export function parseSettings(json) {
  const settings = defaultSettings();

  let stored;
  try {
    stored = JSON.parse(json);
  } catch {
    return settings;
  }
  if (!stored || typeof stored !== 'object') return settings;

  copyBooleans(settings.sources, stored.sources);
  copyBooleans(settings.hands, stored.hands);
  copyBooleans(settings.points, stored.points);
  copyBooleans(settings.view, stored.view);

  if (BRUSHES.includes(stored.brush)) settings.brush = stored.brush;
  if (PALETTE_KEYS.includes(stored.palette)) settings.palette = stored.palette;
  if (FILTERS.includes(stored.filter)) settings.filter = stored.filter;
  if (DEPTH_MODES.includes(stored.depthMode)) settings.depthMode = stored.depthMode;
  if (DEPTH_SOURCES.includes(stored.depthFrom)) settings.depthFrom = stored.depthFrom;
  if (FLOWS.includes(stored.flow)) settings.flow = stored.flow;
  if (typeof stored.echo === 'boolean') settings.echo = stored.echo;
  for (const key of Object.keys(RANGES)) {
    if (inRange(stored[key], RANGES[key])) settings[key] = stored[key];
  }
  if (isValidCalibration(stored.calibration)) {
    settings.calibration = { nearPalm: stored.calibration.nearPalm, farPalm: stored.calibration.farPalm };
  }
  return settings;
}

export function loadSettings(storage = globalThis.localStorage) {
  try {
    return parseSettings(storage?.getItem(STORAGE_KEY) ?? null);
  } catch {
    // localStorage can throw when it is blocked (e.g. some private modes).
    return defaultSettings();
  }
}

export function saveSettings(settings, storage = globalThis.localStorage) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Blocked or full storage: settings just won't survive a reload.
  }
}

/** Clamp a slider value into its allowed range. */
export function clampSetting(key, value) {
  const { min, max } = RANGES[key];
  return Math.min(max, Math.max(min, value));
}
