/**
 * A "pen" follows one drawing landmark (for example the right index
 * fingertip, or the left wrist). While drawing is on, the pen owns a stroke
 * and feeds it points; when drawing turns off, or the landmark disappears
 * from view, its stroke ends. Each pen has its own smoother, because
 * smoothing keeps memory of that landmark's previous positions.
 *
 * Kept free of Three.js and the DOM so it can be unit-tested with fakes.
 *
 * @param {object} deps
 * @param {() => object} deps.startStroke             creates a new stroke
 * @param {(stroke, point) => void} deps.addPoint     extends a stroke
 * @param {(key: string) => {filter: Function, reset: Function}} deps.createSmoother
 *   makes the smoother for one pen (gets the pen's key, e.g. "body:27")
 * @param {number} [deps.maxJump=2.5] world units a landmark may move between
 *   two frames before it counts as a tracking glitch (a "teleport"): the
 *   stroke is cut there instead of drawing a long straight line across the scene
 */
export function createPens({ startStroke, addPoint, createSmoother, maxJump = 2.5 }) {
  const pens = new Map();
  let fedThisFrame = new Set();

  function get(key) {
    let pen = pens.get(key);
    if (!pen) {
      pen = { stroke: null, smoother: createSmoother(key), last: null };
      pens.set(key, pen);
    }
    return pen;
  }

  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  return {
    /** Call once per frame, before feeding any points. */
    beginFrame() {
      fedThisFrame = new Set();
    },

    /**
     * Feed the current position of one drawing landmark.
     * @param {string} key      which landmark this is, e.g. "hand1:8"
     * @param {{x,y,z}} point   raw world position
     * @param {number} timeMs   frame time
     * @param {boolean} drawing whether drawing is on for this landmark
     * @returns {{x,y,z}} the smoothed position (used for the cursor)
     */
    feed(key, point, timeMs, drawing) {
      fedThisFrame.add(key);
      const pen = get(key);
      // A jump this big in one frame is a bad detection, not real movement: cut the stroke.
      const teleported = pen.last !== null && distance(pen.last, point) > maxJump;
      pen.last = { x: point.x, y: point.y, z: point.z };
      if (!drawing || teleported) pen.stroke = null;
      if (drawing && !pen.stroke) {
        pen.smoother.reset(); // don't blend with where the last stroke ended
        pen.stroke = startStroke();
      }
      const smoothed = pen.smoother.filter(point, timeMs);
      if (pen.stroke) addPoint(pen.stroke, smoothed);
      return smoothed;
    },

    /** Call once per frame, after feeding: pens that weren't fed end their stroke. */
    endFrame() {
      for (const [key, pen] of pens) {
        if (!fedThisFrame.has(key)) {
          pen.stroke = null;
          pen.last = null; // it may come back anywhere
        }
      }
    },

    /** End every stroke. If drawing is still on, new strokes start on the next feed. */
    endAll() {
      for (const pen of pens.values()) {
        pen.stroke = null;
        pen.last = null;
      }
    },
  };
}
