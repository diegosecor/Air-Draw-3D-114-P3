import { startCamera, startVideoFile } from './camera.js';
import { createTracker } from './trackers.js';
import { createTimeline } from './timeline.js';
import { createMotionTimeline } from './motion.js';
import { createScene, FLOOR_Y, RING_RADIUS } from './scene.js';
import { createHud } from './hud.js';
import { createMenu } from './menu.js';
import { skeletonToWorld, planeForAspect } from './mapping.js';
import { isPinching } from './gestures.js';
import {
  estimateDepth,
  apparentSize,
  bodyImageScale,
  createAutoDepth,
  isValidCalibration,
  DEFAULT_CALIBRATION,
  DEPTH_NEAR,
  DEPTH_FAR,
} from './depth.js';
import { createSmoother } from './smoothing.js';
import { loadSettings, saveSettings, clampSetting, RANGES } from './settings.js';
import {
  SOURCES,
  SOURCE_NAMES,
  DRAW_POINTS,
  activeDrawPoints,
  ensureDrawPoints,
  createVisibilityGate,
  handLabel,
} from './sources.js';
import { PALETTES } from './palettes.js';
import { SHOTS, SHOT_KEYS, LENSES } from './shots.js';
import { createPens } from './pens.js';
import { startDevLog } from './devLog.js';

/**
 * How strongly each source's image z is applied. The body normally uses its
 * 3D skeleton in metres instead (see skeletonToWorld); its image z is only a
 * fallback and is very noisy (still ankles swung from -0.2 to +0.46 in a
 * ball-handling video), so it is toned well down.
 */
const Z_SCALE = { hands: 1, face: 1, body: 0.08 };
const SLOTS = ['hand0', 'hand1', 'face', 'body'];

const video = document.getElementById('webcam');
const statusEl = document.getElementById('status');
const statsEl = document.getElementById('stats');
const diagEl = document.getElementById('diag');
const toastEl = document.getElementById('toast');
const noticeEl = document.getElementById('notice');
const overlay = document.getElementById('overlay');
const startButton = document.getElementById('start');
const startVideoButton = document.getElementById('start-video');
const fileInput = document.getElementById('video-file');
const errorEl = document.getElementById('error');

const settings = loadSettings();

/** A problem that stops the app from running at all: explain it on the start screen. */
function showFatal(message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
  startButton.disabled = true;
  startVideoButton.disabled = true;
  // Keep index.html's generic "the app could not load" check from replacing this message.
  window.__airDrawReady = true;
}

let view;
try {
  view = createScene(document.getElementById('scene'));
} catch (err) {
  // Three.js throws here when the browser can't create a WebGL context.
  showFatal(
    'Your browser could not start WebGL, which the 3D view needs. Turn on hardware acceleration in the browser ' +
      'settings, update your graphics driver, or try another browser.',
  );
  throw err;
}
const hud = createHud(document.getElementById('annotations'));

/** Echo: how often (ms) a copy of each tracked skeleton is stamped while drawing. */
const ECHO_INTERVAL_MS = 120;

let cameraReady = false; // true once the video element has a source (webcam or file)
let inputKind = 'camera'; // 'camera' (mirrored, live) or 'video' (a loaded file)
let motion = null; // motion analysis of the loaded video (motion.js)
let depthGauge = []; // { label, value } per tracked thing, for the NEAR/FAR meter
let lastFrameTime = null;
let plane = planeForAspect(16 / 9);
let drawingOn = false;
let lastPalm = null; // palm size of the first tracked hand, for calibration
let detectedCount = 0; // hands/faces/bodies tracked in the last frame
let anyDrawPointLastFrame = true; // whether anything was selected to draw with
let annotations = [];

/**
 * Each camera / video frame must be processed exactly once. The screen
 * refreshes faster (60 Hz) than a camera delivers frames (25-30 fps), and
 * handling the same frame two or three times fed the filters repeated
 * points, which let one-frame glitches slip through the median filters.
 * requestVideoFrameCallback tells us exactly when a new frame is shown;
 * browsers without it fall back to watching video.currentTime.
 */
let videoFrameId = 0;
let lastVideoFrameAt = -Infinity; // performance.now() of the last frame callback
let lastProcessedFrame = null;
const exactFrames = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
let frameCallback = null;
/** (Re)start counting presented frames; called again whenever the input changes. */
function watchVideoFrames() {
  if (!exactFrames) return;
  if (frameCallback !== null) video.cancelVideoFrameCallback(frameCallback);
  const onVideoFrame = () => {
    videoFrameId += 1;
    lastVideoFrameAt = performance.now();
    frameCallback = video.requestVideoFrameCallback(onVideoFrame);
  };
  frameCallback = video.requestVideoFrameCallback(onVideoFrame);
}
watchVideoFrames();

/** Identifies the frame on screen now; equal values mean "same frame as before". */
function currentFrameKey() {
  // If frame callbacks stopped arriving for any reason, fall back to the
  // video clock rather than freezing the tracking.
  const callbacksAlive = exactFrames && performance.now() - lastVideoFrameAt < 250;
  return callbacksAlive ? `frame:${videoFrameId}` : `time:${video.currentTime}`;
}
/** Process the current frame again even if it isn't new (after a settings change). */
function reprocessFrame() {
  lastProcessedFrame = null;
}

// --- Trackers: one per source, loaded the first time that source is switched on ---

const trackers = { hands: null, face: null, body: null };
const loading = {};
const failed = {};

/** Start loading the model of every enabled source that isn't loaded yet. */
function ensureTrackers() {
  if (!cameraReady) return Promise.resolve();
  const loads = [];
  for (const kind of SOURCES) {
    if (!settings.sources[kind] || trackers[kind] || loading[kind] || failed[kind]) continue;
    loading[kind] = true;
    loads.push(
      createTracker(kind)
        .then((tracker) => {
          trackers[kind] = tracker;
          reprocessFrame(); // show the new tracking right away, even on a paused video
        })
        .catch((err) => {
          console.error(err);
          failed[kind] = err.message;
        })
        .finally(() => {
          loading[kind] = false;
        }),
    );
  }
  return Promise.all(loads);
}

// --- Pens: one per drawing landmark (see pens.js) ---

const pens = createPens({
  startStroke: () => view.startStroke(settings.brush, settings.brushSize),
  addPoint: (stroke, point) => view.addPoint(stroke, point),
  // Body points glitch for a frame or two (a ball passing between the legs):
  // a wider median removes those; hands and face keep the quicker default.
  createSmoother: (key) => createSmoother(key.startsWith('body') ? { medianWindow: 5 } : {}),
});

/** Echo strokes per skeleton slot, and when each last stamped. */
const echoes = new Map();

/** Which body landmarks are visible enough to draw (see createVisibilityGate). */
const visibility = createVisibilityGate();

/** End every stroke; if drawing is on, new ones start next frame (with the current brush). */
function endAllStrokes() {
  pens.endAll();
  echoes.clear();
  visibility.reset();
  reprocessFrame(); // settings changed: apply them even if the video is paused
}

/** While drawing with echo on, stamp a copy of this skeleton every ECHO_INTERVAL_MS. */
function updateEcho(slot, source, joints, drawing, timeMs) {
  if (!drawing || !settings.echo) {
    echoes.delete(slot);
    return;
  }
  let echo = echoes.get(slot);
  if (!echo) {
    echo = { stroke: view.startEcho(source), lastStamp: -Infinity };
    echoes.set(slot, echo);
  }
  if (timeMs - echo.lastStamp >= ECHO_INTERVAL_MS) {
    view.stampEcho(echo.stroke, joints);
    echo.lastStamp = timeMs;
  }
}

function clearDrawing() {
  view.clearStrokes();
  endAllStrokes();
}

let toastTimer = null;
/** Big, short-lived message in the middle of the screen. */
function showToast(text, durationMs = 1200) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, durationMs);
}

function setDrawing(on, announce = true) {
  drawingOn = on;
  menu.setDrawing(on);
  if (!on) endAllStrokes();

  // Drawing with nothing selected to draw with would silently do nothing.
  const switchedOn = on ? ensureDrawPoints(settings) : [];
  if (switchedOn.length > 0) {
    menu.refreshPoints();
    save();
  }

  // Immediate feedback, so it's obvious the key press arrived.
  if (announce) {
    const extra = switchedOn.length > 0 ? ` · ${switchedOn.join(', ').toUpperCase()} ON` : '';
    showToast(on ? `● DRAWING ON${extra}` : '○ DRAWING OFF');
  }
}

// --- Applying settings ---

const save = () => saveSettings(settings);

function applyPalette() {
  // The palette only colours the 3D scene; the menu and HUD keep one fixed look.
  view.setPalette(PALETTES[settings.palette]);
  endAllStrokes();
}

function applyFilter() {
  view.setFilter(settings.filter);
  view.setFilterSize('pixel', settings.pixelSize);
  view.setFilterSize('ascii', settings.asciiSize);
}

function applyView() {
  view.setSkeletonVisible(settings.view.skeleton);
  view.setStageVisible(settings.view.stage);
  view.setGuidesVisible(settings.view.guides);
  view.setAutoRotate(settings.view.autoRotate);
  view.setHandheld(settings.view.handheld);
  video.hidden = !settings.view.camera;
}

/**
 * Self-calibrating depth estimators, one per tracked thing (each hand, the
 * face, the body), because each has its own size and its own range of motion.
 */
const autoDepths = new Map();
/**
 * A whole body rarely moves toward the camera quickly, but its measured size
 * swings whenever the person turns or bends (in a ball-handling video, every
 * second). So the body's depth is smoothed over half a second, and its
 * minimum range is 3x (e.g. 1.5 m to 4.5 m from the camera) instead of 1.6x,
 * so the normal +-5% wobble of the measurement isn't blown up into big depth
 * swings while the person stands still. Measured on that video's still feet:
 * movement went from 2.84 to 0.95 units per second. Hands and face keep the
 * quick, sensitive default.
 */
const BODY_DEPTH = { tau: 0.5, windowSec: 0.5, minRatio: 3 };
function autoDepthFor(slot) {
  if (!autoDepths.has(slot)) autoDepths.set(slot, createAutoDepth(slot === 'body' ? BODY_DEPTH : {}));
  return autoDepths.get(slot);
}

/** Depth calibration from the menu: capture near/far by hand, or go back to automatic. */
function calibrate(which) {
  if (which === 'reset') {
    settings.depthMode = 'auto';
    settings.calibration = { ...DEFAULT_CALIBRATION };
    for (const estimator of autoDepths.values()) estimator.reset();
    save();
    return 'Back to automatic depth: move closer and farther once and it learns your range.';
  }
  if (lastPalm === null) return 'Turn on Hands and show your hand to the camera first.';

  const next = { ...settings.calibration, [which === 'near' ? 'nearPalm' : 'farPalm']: lastPalm };
  if (!isValidCalibration(next)) {
    return which === 'near'
      ? 'That is not closer than the far point. Bring your hand nearer and try again.'
      : 'That is not farther than the near point. Move your hand back and try again.';
  }
  settings.calibration = next;
  settings.depthMode = 'manual';
  save();
  return `${which === 'near' ? 'Near' : 'Far'} point saved. Hands now use your manual calibration.`;
}

const menu = createMenu(settings, {
  change: () => {
    endAllStrokes();
    save();
  },
  sources: () => {
    endAllStrokes();
    ensureTrackers();
    save();
  },
  palette: () => {
    applyPalette();
    save();
  },
  filter: () => {
    applyFilter();
    save();
  },
  view: () => {
    applyView();
    save();
  },
  flow: () => {
    view.setFlow(settings.flow, settings.flowSpeed);
    save();
  },
  useCamera: () => startInput(() => startCamera(video), 'camera'),
  loadVideo: () => fileInput.click(),
  calibrate,
  clear: clearDrawing,
  toggleDrawing: () => setDrawing(!drawingOn),
  toggleGravity: () => setGravity(!view.isGravityOn()),
  shot: playShot,
  lens: (mm) => {
    view.setLens(mm);
    showToast(`◎ ${mm} MM · ${LENSES.find((lens) => lens.mm === mm).name.toUpperCase()}`);
  },
  cameraReset: () => {
    view.resetCamera();
    showToast('◎ RESET VIEW');
  },
});

/** Play a camera move from shots.js ('orbit', 'push', ...). */
function playShot(name) {
  view.playShot(name);
  showToast(`▶ ${SHOTS[name].name.toUpperCase()}`);
}

/** Gravity on: everything drawn falls to the floor (and new strokes rain down). */
function setGravity(on) {
  view.setGravity(on);
  menu.setGravity(on);
  showToast(on ? '↓ GRAVITY ON' : 'GRAVITY OFF');
}

applyPalette();
applyFilter();
applyView();
view.setFlow(settings.flow, settings.flowSpeed);
setDrawing(false, false);

// --- Keyboard ---
// Listening in the capture phase (the `true` argument) means we see the key
// before any focused button or checkbox does.

window.addEventListener(
  'keydown',
  (event) => {
    // Leave browser shortcuts alone: Ctrl+C must copy, not clear the drawing.
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Space') {
      event.preventDefault();
      event.stopPropagation();
      // A focused checkbox or button would also react to this Space (for
      // example switching Hands off), so take the focus away first.
      if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
        document.activeElement.blur();
      }
      if (!event.repeat) setDrawing(!drawingOn);
      return;
    }
    if (event.code === 'KeyC') {
      clearDrawing();
    } else if (event.code === 'KeyG') {
      setGravity(!view.isGravityOn());
    } else if (event.code === 'KeyM') {
      menu.toggleOpen();
    } else if (/^Digit[1-8]$/.test(event.code)) {
      playShot(SHOT_KEYS[Number(event.code.slice(5)) - 1]);
    } else if (event.code === 'Escape' && view.cameraState().shot) {
      view.stopShot();
    } else if ((event.code === 'BracketLeft' || event.code === 'BracketRight') && settings.filter !== 'glow') {
      const key = settings.filter === 'ascii' ? 'asciiSize' : 'pixelSize';
      const step = RANGES[key].step * (event.code === 'BracketRight' ? 1 : -1);
      settings[key] = clampSetting(key, settings[key] + step);
      applyFilter();
      menu.showFilterSize();
      save();
    }
  },
  true,
);

window.addEventListener(
  'keyup',
  (event) => {
    if (event.code === 'Space') {
      event.preventDefault();
      event.stopPropagation();
    }
  },
  true,
);

// --- Startup ---

function setStatus(text) {
  if (statusEl.textContent !== text) statusEl.textContent = text;
}

/** Show an error on the start screen. `kind` is what failed, so "Try again" retries the right thing. */
function showError(message, kind = 'camera') {
  overlay.hidden = false;
  errorEl.textContent = message;
  errorEl.hidden = false;
  startButton.disabled = false;
  startVideoButton.disabled = false;
  startButton.textContent = kind === 'camera' ? 'Try again' : 'Start camera';
  startVideoButton.textContent = kind === 'video' ? 'Try another video' : 'Use a video file';
}

const timeline = createTimeline(video, {
  // A jump in the video is not movement: don't let it into the chart or the drawing.
  onSeek: () => {
    motion?.breakSegment();
    endAllStrokes();
  },
});

/**
 * Switch the input to the webcam or a video file, then load the tracking models.
 * @param {() => Promise} begin  starts the input (startCamera / startVideoFile)
 * @param {'camera'|'video'} kind
 */
async function startInput(begin, kind) {
  startButton.disabled = true;
  startVideoButton.disabled = true;
  errorEl.hidden = true;
  const wasRunning = cameraReady;
  try {
    startButton.textContent = kind === 'camera' ? 'Starting camera…' : 'Opening video…';
    await begin();
    watchVideoFrames();
    inputKind = kind;
    plane = planeForAspect(video.videoWidth / video.videoHeight);
    // A loaded video is shown as recorded; only the live webcam is a mirror.
    video.classList.toggle('mirrored', kind === 'camera');
    document.body.classList.toggle('has-timeline', kind === 'video');
    endAllStrokes();
    for (const estimator of autoDepths.values()) estimator.reset();
    cameraReady = true;

    if (kind === 'video') {
      motion = createMotionTimeline(video.duration);
      timeline.show(motion);
    } else {
      motion = null;
      timeline.hide();
    }

    startButton.textContent = 'Loading tracking models…';
    for (const source of SOURCES) delete failed[source]; // retry anything that failed before
    await ensureTrackers();

    const enabled = SOURCES.filter((source) => settings.sources[source]);
    const firstFailure = enabled.map((source) => failed[source]).find(Boolean);
    if (enabled.length > 0 && enabled.every((source) => failed[source])) throw new Error(firstFailure);

    overlay.hidden = true;
    startButton.disabled = false;
    startVideoButton.disabled = false;
    startButton.textContent = 'Start camera';
    startVideoButton.textContent = 'Use a video file';
  } catch (err) {
    console.error(err);
    // If the previous input is still playing (e.g. the file was not a video and
    // nothing was replaced), keep the app running and just say what went wrong.
    const stillRunning = wasRunning && video.readyState >= 2 && (video.srcObject || video.currentSrc);
    if (stillRunning && overlay.hidden) {
      startButton.disabled = false;
      startVideoButton.disabled = false;
      startButton.textContent = 'Start camera';
      showToast(`⚠ ${err.message}`, 4000);
    } else {
      cameraReady = false;
      showError(err.message, kind);
    }
  }
}

startButton.addEventListener('click', () => startInput(() => startCamera(video), 'camera'));
startVideoButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  fileInput.value = ''; // so choosing the same file again still fires `change`
  if (file) startInput(() => startVideoFile(video, file), 'video');
});

// --- Tracking and drawing, every frame ---

const fmt = (n) => (n >= 0 ? ' ' : '') + n.toFixed(2);

/** Caption with a leader line next to the first drawing point of a tracked thing. */
function caption(source, slot, name, option, anchor, depth) {
  const toLeft = slot === 'hand0' || slot === 'face';
  return {
    anchor,
    offset: { x: toLeft ? -70 : 70, y: -60 },
    accent: drawingOn,
    lines: [
      `${name} · ${option ? DRAW_POINTS[source][option].name.toUpperCase() : 'TRACKING'}`,
      `X${fmt(anchor.x)} Y${fmt(anchor.y)} Z${fmt(anchor.z)}`,
      `DEPTH${fmt(depth)}`,
    ],
  };
}

let lastVideoClock = 0;

function hideAllSkeletons() {
  for (const slot of SLOTS) view.updateSkeleton(slot, null);
}

function updateTracking(timeMs) {
  // readyState >= 2 means the video has a frame we can read.
  if (!cameraReady || video.readyState < 2) {
    annotations = [];
    depthGauge = [];
    lastPalm = null;
    hideAllSkeletons(); // don't leave a frozen skeleton on screen while switching input
    return;
  }
  const frameKey = currentFrameKey();
  if (frameKey === lastProcessedFrame) return; // same frame as last time: nothing new
  lastProcessedFrame = frameKey;
  annotations = [];
  depthGauge = [];
  lastPalm = null;

  // A looping video jumps from the end back to the start: that is not
  // movement, so end the strokes instead of drawing a line across the scene.
  if (inputKind === 'video' && video.currentTime + 0.25 < lastVideoClock) {
    endAllStrokes();
    motion?.breakSegment();
  }
  lastVideoClock = video.currentTime;
  // While a loaded video is paused nothing moves, so don't keep stamping echoes.
  const moving = inputKind === 'camera' || !video.paused;

  const aspect = plane.width / plane.height;
  const mirror = inputKind === 'camera';
  const shownSlots = new Set();
  const tracked = [];
  let anyDrawPoint = false;
  let motionPoint = null; // first drawing point this frame, for the video's motion chart
  pens.beginFrame();

  for (const source of SOURCES) {
    const tracker = settings.sources[source] ? trackers[source] : null;
    if (!tracker) continue;

    let instances;
    try {
      instances = tracker.detect(video, timeMs);
    } catch (err) {
      console.error(err);
      trackers[source] = null;
      failed[source] = `${SOURCE_NAMES[source]} tracking stopped unexpectedly.`;
      continue;
    }

    const drawPoints = activeDrawPoints(settings, source);
    if (drawPoints.length > 0) anyDrawPoint = true;
    const usedLabels = new Set();

    for (const { landmarks, worldLandmarks, handedness } of instances) {
      let slot = source;
      let name = SOURCE_NAMES[source].toUpperCase();

      if (source === 'hands') {
        const label = handLabel(handedness, usedLabels);
        if (!settings.hands[label]) continue;
        slot = label === 'Left' ? 'hand0' : 'hand1';
        name = `${label.toUpperCase()} HAND`;
      }

      // The body uses the model's 3D skeleton in metres for both its distance
      // and its shape (see bodyImageScale / skeletonToWorld). Hands and face
      // use their size in the image and the image z.
      const world = source === 'body' ? worldLandmarks : null;
      const imageHeightsPerMetre = world ? bodyImageScale(landmarks, world, aspect) : 0;
      const size = imageHeightsPerMetre > 0 ? imageHeightsPerMetre : apparentSize(source, landmarks, aspect);
      if (source === 'hands' && lastPalm === null) lastPalm = size;

      // How far from the camera this hand / face / body is (see depth.js),
      // unless depth is switched to "Flat".
      let depth = 0;
      if (settings.depthFrom === 'camera') {
        depth =
          source === 'hands' && settings.depthMode === 'manual'
            ? estimateDepth(landmarks, aspect, settings.calibration)
            : autoDepthFor(slot).update(size, timeMs);
        depthGauge.push({ label: name, value: depth });
      }

      // Anchor the body at its feet when they are in view (they are usually
      // planted); otherwise (e.g. sitting at a laptop) at the hips.
      const feetVisible = world && [27, 28].every((i) => (landmarks[i]?.visibility ?? 0) >= 0.5);
      const joints = skeletonToWorld(landmarks, plane, {
        depth,
        zScale: Z_SCALE[source],
        mirror,
        world,
        imageHeightsPerMetre,
        anchor: feetVisible ? [27, 28] : [],
      });
      const drawing = drawingOn || (source === 'hands' && isPinching(landmarks));

      const tips = [];
      for (const { index } of drawPoints) {
        const key = `${slot}:${index}`;
        if (!visibility.update(key, source, landmarks[index])) continue;
        tips.push(pens.feed(key, joints[index], timeMs, drawing));
        motionPoint ??= joints[index];
      }
      if (moving) updateEcho(slot, source, joints, drawing, timeMs);

      view.updateSkeleton(slot, joints, tips, drawing);
      shownSlots.add(slot);
      tracked.push(name);
      annotations.push(caption(source, slot, name, drawPoints[0]?.option, tips[0] ?? joints[0], depth));
    }
  }

  // Motion chart for a loaded video: how fast the first drawing point moves.
  if (motion && motionPoint && !video.paused) motion.record(video.currentTime, motionPoint);

  for (const slot of SLOTS) {
    if (!shownSlots.has(slot)) {
      view.updateSkeleton(slot, null);
      echoes.delete(slot);
    }
  }
  // Anything that left the frame, or was switched off, ends its stroke.
  pens.endFrame();

  menu.setPalm(lastPalm);
  detectedCount = tracked.length;
  anyDrawPointLastFrame = anyDrawPoint;
  const failure = SOURCES.map((source) => settings.sources[source] && failed[source]).find(Boolean);
  if (failure) setStatus(`⚠ ${failure.toUpperCase()}`);
  else if (!SOURCES.some((source) => settings.sources[source])) setStatus('TURN ON HANDS, FACE OR BODY IN THE MENU');
  else if (tracked.length === 0) setStatus('NOTHING TRACKED YET · STEP INTO VIEW');
  else if (!anyDrawPoint) setStatus('PICK WHAT DRAWS IN 2 · DRAW WITH');
  else setStatus(`${drawingOn ? '● DRAWING' : '○ NOT DRAWING'} · ${tracked.join(' · ')}`);
}

/**
 * One line that shows every link of the chain, so when nothing draws it's
 * obvious which link is broken: camera -> model -> detection -> draw switch.
 */
function diagnostics() {
  const input = inputKind === 'video' ? 'VIDEO' : 'CAM';
  const camera = cameraReady ? `${input} ✓ ${video.videoWidth}×${video.videoHeight}` : `${input} ✗`;
  const models = SOURCES.filter((source) => settings.sources[source])
    .map((source) => {
      const state = trackers[source] ? '✓' : loading[source] ? '…' : failed[source] ? '✗' : '–';
      return `${source.toUpperCase()} MODEL ${state}`;
    })
    .join(' · ');
  return `${camera} · ${models || 'NO TRACKING'} · DETECTED ${detectedCount} · DRAW ${drawingOn ? 'ON' : 'OFF'}`;
}

/** Loading / error messages for the tracking section of the menu. */
function trackingHint() {
  const messages = [];
  for (const source of SOURCES) {
    if (!settings.sources[source]) continue;
    if (loading[source]) messages.push(`Loading ${SOURCE_NAMES[source].toLowerCase()} model…`);
    else if (failed[source]) messages.push(failed[source]);
  }
  return messages.join(' ');
}

const RING_LABEL = {
  anchor: { x: RING_RADIUS, y: FLOOR_Y, z: 0 },
  offset: { x: 40, y: 18 },
  lines: [`R ${RING_RADIUS.toFixed(2)}`],
};

function frame(timeMs) {
  // Seconds since the last frame, capped so a background tab doesn't jump the time flow.
  const dt = lastFrameTime === null ? 0 : Math.min(0.1, (timeMs - lastFrameTime) / 1000);
  lastFrameTime = timeMs;

  updateTracking(timeMs);
  view.render(dt);
  timeline.update();

  const { strokes, elements } = view.stats();
  const cameraState = view.cameraState();
  menu.setCamera(cameraState);
  const stats = `STROKES ${strokes} · ELEMENTS ${elements.toLocaleString('en-US')} · LENS ${Math.round(cameraState.lens)} MM`;
  if (statsEl.textContent !== stats) statsEl.textContent = stats;
  const diag = diagnostics();
  if (diagEl.textContent !== diag) diagEl.textContent = diag;
  // Drawing is on but nothing can draw: say why, at the bottom of the screen.
  let notice = '';
  if (drawingOn && cameraReady && detectedCount === 0) notice = 'DRAWING IS ON · BUT NOTHING IS DETECTED YET';
  else if (drawingOn && cameraReady && !anyDrawPointLastFrame) notice = 'DRAWING IS ON · BUT NOTHING IS SELECTED IN MENU 2 · DRAW WITH';
  if (noticeEl.textContent !== notice) noticeEl.textContent = notice;
  menu.setTrackingHint(trackingHint());

  const labels = settings.view.labels ? [...annotations, ...(settings.view.stage ? [RING_LABEL] : [])] : [];
  const gauge = settings.view.labels ? { entries: depthGauge, min: DEPTH_FAR, max: DEPTH_NEAR } : null;
  // Keep labels out from under the menu panel when it is open.
  hud.draw(view.camera, labels, gauge, { right: menu.isOpen() ? 300 : 16 });

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Tells the fallback check in index.html that the app's code loaded.
window.__airDrawReady = true;

// Dev only: mirror the app's state to the dev server's terminal (see devLog.js).
startDevLog(() => ({
  diag: diagEl.textContent,
  status: statusEl.textContent,
  stats: statsEl.textContent,
  startScreen: overlay.hidden ? 'hidden' : `visible (${startButton.textContent})`,
  error: errorEl.hidden ? '' : errorEl.textContent,
  trackingHint: trackingHint(),
  drawWith: SOURCES.filter((source) => settings.sources[source]).flatMap((source) =>
    activeDrawPoints(settings, source).map(({ option }) => `${source}.${option}`),
  ),
  pageHasKeyboardFocus: document.hasFocus(),
}));
