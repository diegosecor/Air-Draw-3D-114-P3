/**
 * What can be tracked, and which of its landmarks can draw.
 * Each drawing option maps to one or more MediaPipe landmark indices
 * (e.g. "wrists" draws with both wrists at once).
 */
export const SOURCES = ['hands', 'face', 'body'];

export const SOURCE_NAMES = { hands: 'Hands', face: 'Face', body: 'Full body' };

export const DRAW_POINTS = {
  hands: {
    thumb: { name: 'Thumb', indices: [4] },
    index: { name: 'Index', indices: [8] },
    middle: { name: 'Middle', indices: [12] },
    ring: { name: 'Ring', indices: [16] },
    pinky: { name: 'Pinky', indices: [20] },
  },
  face: {
    nose: { name: 'Nose', indices: [1] },
    eyes: { name: 'Eyes', indices: [468, 473] }, // iris centres
    mouth: { name: 'Mouth', indices: [13] },
    chin: { name: 'Chin', indices: [152] },
  },
  body: {
    head: { name: 'Head', indices: [0] },
    wrists: { name: 'Wrists', indices: [15, 16] },
    elbows: { name: 'Elbows', indices: [13, 14] },
    knees: { name: 'Knees', indices: [25, 26] },
    ankles: { name: 'Ankles', indices: [27, 28] },
  },
};

/** What draws when a tracked source has nothing selected. */
export const DEFAULT_DRAW_POINT = { hands: 'index', face: 'nose', body: 'wrists' };

/**
 * Turning drawing on while nothing is selected to draw with would silently
 * do nothing, so switch on the default point of every tracked source that
 * has none. Edits `settings` in place.
 * @returns {string[]} names of the options that were switched on (e.g. ['Index'])
 */
export function ensureDrawPoints(settings) {
  const enabled = [];
  for (const source of SOURCES) {
    if (!settings.sources[source]) continue;
    if (Object.values(settings.points[source]).some(Boolean)) continue;
    const option = DEFAULT_DRAW_POINT[source];
    settings.points[source][option] = true;
    enabled.push(DRAW_POINTS[source][option].name);
  }
  return enabled;
}

/**
 * The landmarks that should draw for one source, given the settings.
 * @returns {Array<{option: string, index: number}>}
 */
export function activeDrawPoints(settings, source) {
  const points = [];
  for (const [option, { indices }] of Object.entries(DRAW_POINTS[source])) {
    if (!settings.points[source][option]) continue;
    for (const index of indices) points.push({ option, index });
  }
  return points;
}

/** Body landmarks below this visibility are probably off-screen. */
/**
 * Decides, landmark by landmark, whether it can draw this frame.
 *
 * Only the body (pose) model really estimates `visibility`; hand and face
 * landmarks also carry the field but it is always 0, so it is ignored for
 * them (otherwise nothing would ever draw with your hands).
 *
 * For the body it uses hysteresis: a point starts drawing once it is clearly
 * visible (>= `on`), and only stops after being clearly hidden (< `off`) for
 * `holdFrames` frames in a row. In a dance video a wrist that swings behind
 * the body flickers between visible and hidden; cutting the stroke on every
 * flicker broke it into many pieces (11 pieces became 6 with this gate).
 */
export function createVisibilityGate({ on = 0.5, off = 0.3, holdFrames = 8 } = {}) {
  const states = new Map(); // key -> { drawing, hiddenFrames }

  return {
    /** @returns {boolean} whether the landmark `key` of `source` may draw now */
    update(key, source, landmark) {
      if (!landmark) return false;
      if (source !== 'body') return true;

      const visibility = landmark.visibility ?? 1;
      const state = states.get(key) ?? { drawing: false, hiddenFrames: 0 };
      if (visibility >= on) {
        state.drawing = true;
        state.hiddenFrames = 0;
      } else if (state.drawing && visibility < off) {
        state.hiddenFrames += 1;
        if (state.hiddenFrames >= holdFrames) state.drawing = false;
      } else if (state.drawing) {
        state.hiddenFrames = 0; // in between: keep drawing
      }
      states.set(key, state);
      return state.drawing;
    },
    /** Forget everything (e.g. when a new video starts). */
    reset() {
      states.clear();
    },
  };
}

/**
 * MediaPipe labels each hand Left or Right. It occasionally gives both hands
 * the same label; `used` makes sure two hands never share a label (and pens).
 */
export function handLabel(handedness, used) {
  let label = handedness?.[0]?.categoryName === 'Left' ? 'Left' : 'Right';
  if (used.has(label)) label = label === 'Left' ? 'Right' : 'Left';
  used.add(label);
  return label;
}
