import { SOURCES, SOURCE_NAMES, DRAW_POINTS } from './sources.js';
import { PALETTES, PALETTE_KEYS } from './palettes.js';
import { BRUSHES, FILTERS, RANGES, DEPTH_SOURCES, FLOWS } from './settings.js';
import { SHOTS, SHOT_KEYS, LENSES } from './shots.js';

const HAND_SIDES = ['Left', 'Right'];
const DEPTH_FROM_NAMES = { camera: 'Camera distance', flat: 'Flat' };
const FLOW_NAMES = { off: 'Off', up: 'Up', side: 'Side', back: 'Back' };
const BRUSH_NAMES = { dust: 'Dust', filaments: 'Filaments', geometric: 'Geometric' };
const FILTER_NAMES = { glow: 'Glow', pixel: 'Pixel', ascii: 'ASCII' };
const VIEW_NAMES = {
  skeleton: 'Skeleton',
  labels: 'Labels',
  guides: 'Depth guides',
  autoRotate: 'Auto-rotate',
  camera: 'Camera preview',
  stage: 'Floor ring',
};

/**
 * The settings panel. It edits the `settings` object in place and calls
 * `on.<what>()` so main.js can react (save, rebuild, clear, recalibrate...).
 */
export function createMenu(settings, on) {
  const $ = (id) => document.getElementById(id);

  // --- Open / close ---
  const body = $('menu-body');
  const toggle = $('menu-toggle');
  function setOpen(open) {
    body.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }
  toggle.addEventListener('click', () => setOpen(body.hidden));
  // On a narrow window the open menu would cover the whole scene: start closed.
  if (window.innerWidth < 760) setOpen(false);

  $('draw-toggle').addEventListener('click', () => on.toggleDrawing());
  $('gravity-toggle').addEventListener('click', () => on.toggleGravity());

  // --- 1. Tracking ---
  $('use-camera').addEventListener('click', () => on.useCamera());
  $('load-video').addEventListener('click', () => on.loadVideo());
  for (const source of SOURCES) {
    addCheckbox('source-options', SOURCE_NAMES[source], settings.sources[source], (checked) => {
      settings.sources[source] = checked;
      showDrawGroups();
      on.sources();
    });
  }

  // --- 2. Draw with ---
  for (const side of HAND_SIDES) {
    addCheckbox('hand-side-options', `${side} hand`, settings.hands[side], (checked) => {
      settings.hands[side] = checked;
      on.change();
    });
  }
  // Kept so the boxes can be re-synced when main.js changes a point itself.
  const pointBoxes = [];
  for (const source of SOURCES) {
    for (const [option, { name }] of Object.entries(DRAW_POINTS[source])) {
      const input = addCheckbox(`${source}-point-options`, name, settings.points[source][option], (checked) => {
        settings.points[source][option] = checked;
        on.change();
      });
      pointBoxes.push({ input, source, option });
    }
  }
  /** Only show drawing options for things that are being tracked. */
  function showDrawGroups() {
    for (const source of SOURCES) $(`${source}-group`).hidden = !settings.sources[source];
  }
  showDrawGroups();

  // --- 3. Brush ---
  for (const brush of BRUSHES) {
    addRadio('brush-options', 'brush', BRUSH_NAMES[brush], settings.brush === brush, () => {
      settings.brush = brush;
      on.change();
    });
  }
  setupSlider('brush-size', RANGES.brushSize, settings.brushSize, (value) => {
    settings.brushSize = value;
    on.change();
  });

  // --- 4. Depth & time ---
  for (const source of DEPTH_SOURCES) {
    addRadio('depth-from-options', 'depth-from', DEPTH_FROM_NAMES[source], settings.depthFrom === source, () => {
      settings.depthFrom = source;
      on.change();
    });
  }
  for (const flow of FLOWS) {
    addRadio('flow-options', 'flow', FLOW_NAMES[flow], settings.flow === flow, () => {
      settings.flow = flow;
      $('flow-speed-row').hidden = flow === 'off';
      on.flow();
    });
  }
  $('flow-speed-row').hidden = settings.flow === 'off';
  setupSlider('flow-speed', RANGES.flowSpeed, settings.flowSpeed, (value) => {
    settings.flowSpeed = value;
    on.flow();
  });
  addCheckbox('echo-options', 'Echo skeleton (motion trail)', settings.echo, (checked) => {
    settings.echo = checked;
    on.change();
  });

  // --- 5. Colour ---
  for (const key of PALETTE_KEYS) {
    const palette = PALETTES[key];
    const label = addRadio('palette-options', 'palette', palette.name, settings.palette === key, () => {
      settings.palette = key;
      on.palette();
    });
    label.classList.add('swatch');
    label.style.setProperty('--from', palette.a);
    label.style.setProperty('--to', palette.b);
    label.style.setProperty('--bg', palette.background[0]);
  }

  // --- 6. Filter ---
  const filterSizeKey = () => (settings.filter === 'ascii' ? 'asciiSize' : 'pixelSize');
  const filterSize = setupSlider('filter-size', RANGES.pixelSize, settings.pixelSize, (value) => {
    settings[filterSizeKey()] = value;
    on.filter();
  });
  function showFilterSize() {
    $('filter-size-row').hidden = settings.filter === 'glow';
    filterSize.setRange(RANGES[filterSizeKey()]);
    filterSize.set(settings[filterSizeKey()]);
  }
  for (const filter of FILTERS) {
    addRadio('filter-options', 'filter', FILTER_NAMES[filter], settings.filter === filter, () => {
      settings.filter = filter;
      showFilterSize();
      on.filter();
    });
  }
  showFilterSize();

  // --- 7. View ---
  for (const [key, name] of Object.entries(VIEW_NAMES)) {
    addCheckbox('view-options', name, settings.view[key], (checked) => {
      settings.view[key] = checked;
      on.view();
    });
  }

  // --- 8. Camera ---
  const shotButtons = new Map();
  SHOT_KEYS.forEach((key, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = SHOTS[key].name;
    button.title = `Key ${i + 1}`;
    button.addEventListener('click', () => on.shot(key));
    $('shot-options').append(button);
    shotButtons.set(key, button);
  });
  const lensInputs = LENSES.map(({ mm, name }) => {
    const label = addRadio('lens-options', 'lens', `${mm} mm`, false, () => on.lens(mm));
    label.title = name;
    return { mm, input: label.querySelector('input') };
  });
  addCheckbox('handheld-options', 'Handheld shake', settings.view.handheld, (checked) => {
    settings.view.handheld = checked;
    on.view();
  });
  $('camera-reset').addEventListener('click', () => on.cameraReset());
  let shownCamera = '';

  // --- 9. Depth calibration ---
  function showCalibration() {
    const { nearPalm, farPalm } = settings.calibration;
    $('calibration-readout').textContent =
      settings.depthMode === 'auto'
        ? 'mode: automatic (learns your range as you move)'
        : `mode: manual · near ${nearPalm.toFixed(3)} · far ${farPalm.toFixed(3)}`;
  }
  for (const which of ['near', 'far', 'reset']) {
    $(`calibrate-${which}`).addEventListener('click', () => {
      $('calibration-hint').textContent = on.calibrate(which);
      showCalibration();
    });
  }
  showCalibration();

  $('clear').addEventListener('click', () => on.clear());

  // A mouse click leaves the control focused, and the next Space press (used
  // to toggle drawing) would click it again. Keyboard users keep their focus.
  $('menu').addEventListener('click', (event) => {
    const focused = document.activeElement;
    if (event.detail > 0 && focused instanceof HTMLElement && $('menu').contains(focused)) focused.blur();
  });

  return {
    toggleOpen: () => setOpen(body.hidden),
    isOpen: () => !body.hidden,
    /** Re-read the drawing points from settings (after main.js switched one on). */
    refreshPoints() {
      for (const { input, source, option } of pointBoxes) input.checked = settings.points[source][option];
    },
    /** Reflect the current filter size (it can also change with the [ ] keys). */
    showFilterSize,
    setDrawing(on) {
      const button = $('draw-toggle');
      button.textContent = on ? 'DRAW: ON' : 'DRAW: OFF';
      button.setAttribute('aria-pressed', String(on));
      button.classList.toggle('active', on);
    },
    setGravity(on) {
      const button = $('gravity-toggle');
      button.setAttribute('aria-pressed', String(on));
      button.classList.toggle('active', on);
    },
    /**
     * Light up the move that is playing and tick the lens in use (none while
     * a move changes the lens, or after one was stopped halfway).
     */
    setCamera({ shot, lens }) {
      const key = `${shot}:${lens.toFixed(1)}`;
      if (key === shownCamera) return;
      shownCamera = key;
      for (const [name, button] of shotButtons) button.classList.toggle('active', name === shot);
      for (const { mm, input } of lensInputs) input.checked = Math.abs(mm - lens) < 0.5;
    },
    setTrackingHint(text) {
      if ($('tracking-hint').textContent !== text) $('tracking-hint').textContent = text;
    },
    /** Live palm size of the tracked hand, to see what "Set near/far" will capture. */
    setPalm(palm) {
      const text = palm === null ? 'palm —' : `palm ${palm.toFixed(3)}`;
      if ($('palm-readout').textContent !== text) $('palm-readout').textContent = text;
    },
  };
}

function addCheckbox(containerId, text, checked, onToggle) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onToggle(input.checked));
  label.append(input, ` ${text}`);
  document.getElementById(containerId).append(label);
  return input;
}

function addRadio(containerId, name, text, checked, onSelect) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = name;
  input.checked = checked;
  input.addEventListener('change', () => input.checked && onSelect());
  label.append(input, ` ${text}`);
  document.getElementById(containerId).append(label);
  return label;
}

function setupSlider(id, range, value, onInput) {
  const input = document.getElementById(id);
  const output = document.getElementById(`${id}-value`);
  const api = {
    setRange({ min, max, step }) {
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
    },
    set(next) {
      input.value = String(next);
      output.textContent = String(next);
    },
  };
  api.setRange(range);
  api.set(value);
  input.addEventListener('input', () => {
    const next = Number(input.value);
    output.textContent = String(next);
    onInput(next);
  });
  return api;
}
