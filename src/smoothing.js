/**
 * SMOOTHING: a One Euro filter.
 * Written by Claude Code (AI) at the author's request; see prompt_log.md.
 *
 * Tracked points shake a little from frame to frame (in a dance video the
 * wrists shook about 3x more than the head). A plain average would remove
 * the shake but make fast movements lag behind the hand. The One Euro filter
 * (Casiez, Roussel & Vogel, CHI 2012) adapts to speed:
 *   - moving slowly  -> low cutoff frequency -> heavy smoothing (no jitter)
 *   - moving fast    -> high cutoff frequency -> light smoothing (no lag)
 *
 * Each frame:
 *   1. Estimate the speed (derivative), itself low-passed so noise doesn't
 *      look like speed.
 *   2. cutoff = minCutoff + beta * speed
 *   3. Low-pass the position with that cutoff.
 * A low-pass with cutoff fc over a time step dt keeps a fraction
 *   alpha = 1 / (1 + tau / dt), where tau = 1 / (2 * PI * fc)
 * of the new value and (1 - alpha) of the previous output.
 *
 * Contract (used by pens.js):
 *   filter(point, timeMs) receives the raw { x, y, z } world point and the
 *     frame time in milliseconds, and returns the smoothed { x, y, z }.
 *   reset() is called when a new stroke starts, so it does not blend with
 *     the end of the previous stroke.
 */

/** Fraction of the new value a low-pass with this cutoff (Hz) keeps over dt seconds. */
export function smoothingAlpha(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

const AXES = ['x', 'y', 'z'];

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * @param {object} [options]
 * @param {number} [options.minCutoff=1.2] Hz; lower = steadier when still, but more lag
 * @param {number} [options.beta=0.3]      how fast the cutoff rises with speed (per world unit / s)
 * @param {number} [options.dCutoff=1.0]   Hz; smoothing of the speed estimate itself
 * @param {number} [options.medianWindow=3] before the One Euro step, each axis is
 *   the median of the last few raw points. The One Euro filter would only soften
 *   a one-frame glitch (e.g. an ankle jumping while a ball passes between the
 *   legs); the median removes it. Costs about one frame of delay.
 */
export function createSmoother({ minCutoff = 1.2, beta = 0.3, dCutoff = 1.0, medianWindow = 3 } = {}) {
  let previous = null; // { time, value: {x,y,z}, speed: {x,y,z} }
  let recent = []; // last raw points, for the median

  return {
    filter(rawPoint, timeMs) {
      if (previous && !(timeMs > previous.time)) {
        // Same frame twice (no new camera frame yet): nothing new to smooth.
        return { ...previous.value };
      }
      recent.push(rawPoint);
      if (recent.length > medianWindow) recent.shift();
      const point = {};
      for (const axis of AXES) point[axis] = median(recent.map((p) => p[axis]));

      if (!previous) {
        previous = { time: timeMs, value: { ...point }, speed: { x: 0, y: 0, z: 0 } };
        return { ...point };
      }
      const dt = (timeMs - previous.time) / 1000;

      // 1. Speed per axis, low-passed.
      const speedAlpha = smoothingAlpha(dCutoff, dt);
      const speed = {};
      for (const axis of AXES) {
        const raw = (point[axis] - previous.value[axis]) / dt;
        speed[axis] = speedAlpha * raw + (1 - speedAlpha) * previous.speed[axis];
      }

      // 2. One cutoff for all three axes, from the overall speed, so the
      //    point is smoothed the same way in every direction.
      const cutoff = minCutoff + beta * Math.hypot(speed.x, speed.y, speed.z);

      // 3. Low-pass the position.
      const alpha = smoothingAlpha(cutoff, dt);
      const value = {};
      for (const axis of AXES) value[axis] = alpha * point[axis] + (1 - alpha) * previous.value[axis];

      previous = { time: timeMs, value, speed };
      return { ...value };
    },

    reset() {
      previous = null;
      recent = [];
    },
  };
}
