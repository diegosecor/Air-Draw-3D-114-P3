/**
 * DEPTH ESTIMATION
 * Written by Claude Code (AI) at the author's request; see prompt_log.md.
 *
 * A single webcam has no real depth, and MediaPipe's landmark z is relative
 * (to the wrist, the face centre or the hips): it describes the shape, not
 * how far you are from the camera. So we use a monocular cue instead: the
 * closer something is to the camera, the bigger it looks in the image.
 *
 * 1. Measure a part that keeps its real size while you move. Turning makes a
 *    part look narrower in one direction only, so each source is measured in
 *    two directions at roughly right angles and the bigger one wins:
 *      hands  palm length (wrist -> middle knuckle)  or  palm width
 *      face   eye corner -> eye corner               or  forehead -> chin
 *      body   shoulder -> shoulder                    or  torso (shoulders -> hips)
 *    Example from a dance video: as the dancer spins, the shoulder width
 *    changes 5x while the torso length barely changes, so the torso keeps
 *    the depth steady.
 * 2. Apparent size is proportional to 1 / distance, so convert it to an
 *    estimated distance (1 / size) before mapping. Otherwise moving near the
 *    camera would change z far more than moving far away.
 * 3. Map that distance linearly between a "near" and a "far" size onto a z
 *    range in world units, and clamp so z never leaves the range.
 *
 * The near/far sizes depend on the camera and the person, so by default they
 * are learned while you draw (createAutoDepth): the biggest and smallest
 * sizes seen so far become near and far, and the extremes slowly relax so one
 * odd frame doesn't stretch the range forever. Hands can also be calibrated
 * by hand from the menu ("Set near" / "Set far").
 *
 * Limitation: a part seen exactly edge-on in both directions at once still
 * looks smaller, which reads as "farther".
 */

/**
 * The two measurements of each source. `from` / `to` are landmark indices
 * (several indices = their midpoint). `scale` makes the second measurement
 * read about the same as the first when facing the camera, so either can win.
 * `needsVisible` skips a measurement whose points the body model thinks are
 * off-screen (hips are often out of frame when you sit at a laptop).
 */
const MEASUREMENTS = {
  hands: [
    { from: [0], to: [9], scale: 1 }, // palm length: wrist -> middle knuckle
    { from: [5], to: [17], scale: 1.25 }, // palm width: index knuckle -> pinky knuckle
  ],
  face: [
    { from: [33], to: [263], scale: 1 }, // outer eye corners
    { from: [10], to: [152], scale: 0.5 }, // forehead -> chin
  ],
  body: [
    { from: [11], to: [12], scale: 1 }, // shoulder width
    { from: [11, 12], to: [23, 24], scale: 0.66, needsVisible: true }, // torso: mid-shoulders -> mid-hips
  ],
};

const MIN_VISIBILITY = 0.5;

/**
 * Hand calibration used until the user calibrates by hand: palm length (as a
 * fraction of the image height) near the camera (~30 cm) and far (~80 cm).
 */
export const DEFAULT_CALIBRATION = Object.freeze({ nearPalm: 0.38, farPalm: 0.12 });

/** World-space z range: far -> DEPTH_FAR, near -> DEPTH_NEAR. */
export const DEPTH_NEAR = 6;
export const DEPTH_FAR = -6;

/** A calibration is usable only if "near" really is bigger than "far". */
export function isValidCalibration(calibration) {
  return (
    !!calibration &&
    Number.isFinite(calibration.nearPalm) &&
    Number.isFinite(calibration.farPalm) &&
    calibration.farPalm > 0 &&
    calibration.nearPalm > calibration.farPalm
  );
}

/** Midpoint of the given landmarks, or null if any is missing / off-screen. */
function midpoint(landmarks, indices, checkVisible) {
  let x = 0;
  let y = 0;
  for (const i of indices) {
    const p = landmarks[i];
    if (!p) return null;
    if (checkVisible && (p.visibility ?? 1) < MIN_VISIBILITY) return null;
    x += p.x;
    y += p.y;
  }
  return { x: x / indices.length, y: y / indices.length };
}

/**
 * How big this hand / face / body looks, in units of the image height: the
 * bigger of its two measurements (see MEASUREMENTS). Landmark x is normalized
 * by the image width and y by the image height, so x is multiplied by the
 * aspect ratio to measure both axes in the same unit.
 */
export function apparentSize(source, landmarks, aspect = 16 / 9) {
  if (!landmarks) return 0;
  let size = 0;
  for (const { from, to, scale, needsVisible } of MEASUREMENTS[source]) {
    const a = midpoint(landmarks, from, needsVisible);
    const b = midpoint(landmarks, to, needsVisible);
    if (!a || !b) continue;
    size = Math.max(size, Math.hypot((b.x - a.x) * aspect, b.y - a.y) * scale);
  }
  return size;
}

/**
 * Body segments compared between the image and the model's 3D skeleton:
 * shoulders, hips, both sides of the torso, thighs and shins.
 */
const BODY_SEGMENTS = [
  [11, 12],
  [23, 24],
  [11, 23],
  [12, 24],
  [23, 25],
  [24, 26],
  [25, 27],
  [26, 28],
];

/**
 * A better size measure for the body, using the pose model's 3D skeleton in
 * metres (`worldLandmarks`): how many image heights one metre of body spans.
 *
 * Each segment's length in the image is compared with the same segment in
 * the 3D skeleton *as seen from the camera* (its x/y extent). When the
 * person turns or bends, both shrink together, so the ratio keeps measuring
 * only the distance to the camera. On a ball-handling video this varied 33%
 * less than the image-only measurement. Bigger = closer.
 *
 * @returns {number} image heights per metre, or 0 if it can't be measured
 */
export function bodyImageScale(landmarks, worldLandmarks, aspect = 16 / 9) {
  if (!landmarks || !worldLandmarks) return 0;
  let image = 0;
  let world = 0;
  for (const [a, b] of BODY_SEGMENTS) {
    const p = landmarks[a];
    const q = landmarks[b];
    const P = worldLandmarks[a];
    const Q = worldLandmarks[b];
    if (!p || !q || !P || !Q) continue;
    // Skip legs (or anything) the model thinks are out of the frame.
    if (Math.min(p.visibility ?? 1, q.visibility ?? 1) < MIN_VISIBILITY) continue;
    image += Math.hypot((q.x - p.x) * aspect, q.y - p.y);
    world += Math.hypot(Q.x - P.x, Q.y - P.y);
  }
  return world > 1e-6 ? image / world : 0;
}

/** Palm length of a hand (used by the manual calibration). */
export function palmSize(landmarks, aspect = 16 / 9) {
  return apparentSize('hands', landmarks, aspect);
}

/**
 * Map an apparent size to world z, given the sizes that count as near and far.
 * Sizes are converted to distances (1 / size) so the mapping is linear in
 * distance, not in size.
 */
export function depthFromSize(size, near, far) {
  if (!(size > 0) || !(near > far) || !(far > 0)) return 0;
  const distance = 1 / size;
  const nearDistance = 1 / near;
  const farDistance = 1 / far;
  // t = 0 at the far point, 1 at the near one.
  const t = (farDistance - distance) / (farDistance - nearDistance);
  const clamped = Math.min(1, Math.max(0, t));
  return DEPTH_FAR + clamped * (DEPTH_NEAR - DEPTH_FAR);
}

/**
 * Hand depth with a fixed calibration (the manual "Set near / Set far" mode).
 * @param {Array<{x: number, y: number, z: number}>} landmarks  21 MediaPipe hand landmarks
 * @param {number} [aspect=16/9]  camera image width / height
 * @param {{nearPalm: number, farPalm: number}} [calibration]
 * @returns {number} z in world units (positive = toward the viewer)
 */
export function estimateDepth(landmarks, aspect = 16 / 9, calibration = DEFAULT_CALIBRATION) {
  if (!isValidCalibration(calibration)) calibration = DEFAULT_CALIBRATION;
  return depthFromSize(palmSize(landmarks ?? [], aspect), calibration.nearPalm, calibration.farPalm);
}

/**
 * Self-calibrating depth for one tracked thing (one hand, the face, the body).
 *
 * @param {object} [options]
 * @param {number} [options.minRatio=1.6]  near size must be at least this many
 *   times the far size; until you have moved that much, the range is widened
 *   around what was seen, so small wobbles don't swing across the whole range
 * @param {number} [options.relax=0.0005]  how fast the extremes drift back
 *   toward the current size (per frame; ~1 minute at 30 fps)
 * @param {number} [options.tau=0.1]  smoothing time constant in seconds: the
 *   depth covers ~63% of a change in this time (higher = steadier but slower).
 *   Measured in seconds, not frames, so it behaves the same at any frame rate.
 * @param {number} [options.windowSec=0.17] sizes are the median over this many
 *   seconds of frames, so a single bad detection can't make the depth jump
 */
export function createAutoDepth({ minRatio = 1.6, relax = 0.0005, tau = 0.1, windowSec = 0.17 } = {}) {
  let near = null; // biggest size seen (closest)
  let far = null; // smallest size seen (farthest)
  let depth = null;
  let lastTime = null;
  let recent = []; // { time, size } over the last windowSec, for the median

  function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function range() {
    if (near === null) return null;
    if (near / far >= minRatio) return { near, far };
    // Not enough movement seen yet: use a range of minRatio centred (in log
    // terms) on what was seen.
    const centre = Math.sqrt(near * far);
    const half = Math.sqrt(minRatio);
    return { near: centre * half, far: centre / half };
  }

  return {
    /**
     * Feed this frame's apparent size; returns the smoothed z in world units.
     * @param {number} rawSize
     * @param {number} [timeMs]  frame time; defaults to 30 fps steps
     */
    update(rawSize, timeMs = (lastTime ?? 0) + 1000 / 30) {
      if (!(rawSize > 0)) return depth ?? 0;
      const dt = lastTime === null ? 0 : Math.max(0, (timeMs - lastTime) / 1000);
      lastTime = timeMs;
      recent.push({ time: timeMs, size: rawSize });
      while (recent.length > 1 && timeMs - recent[0].time > windowSec * 1000) recent.shift();
      const size = median(recent.map((r) => r.size));
      if (near === null) {
        near = size;
        far = size;
      } else {
        near = Math.max(size, near - (near - size) * relax);
        far = Math.min(size, far + (size - far) * relax);
      }
      const { near: n, far: f } = range();
      const target = depthFromSize(size, n, f);
      // Exponential smoothing over time: after `tau` seconds, ~63% of the way.
      const keep = 1 - Math.exp(-dt / tau);
      depth = depth === null ? target : depth + (target - depth) * keep;
      return depth;
    },
    range,
    reset() {
      near = null;
      far = null;
      depth = null;
      lastTime = null;
      recent = [];
    },
  };
}
