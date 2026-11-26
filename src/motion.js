/**
 * Motion timeline for a video: how fast the tracked point moves at each
 * moment. The video's duration is split into equal bins; each bin keeps the
 * highest speed measured inside it, so the chart shows where the movement
 * peaks. Pure data (no DOM), so it can be unit-tested.
 *
 * @param {number} duration  video length in seconds
 * @param {number} [binCount=240]
 */
export function createMotionTimeline(duration, binCount = 240) {
  const bins = new Float32Array(binCount);
  let last = null; // previous sample: { time, x, y, z }

  /** Longest gap between two samples that still counts as continuous movement. */
  const MAX_GAP = 0.5;

  return {
    duration,
    binCount,

    /**
     * Record where the tracked point is at video time `time` (seconds).
     * Speed is world units per second of video time.
     */
    record(time, point) {
      // Some files (e.g. WebM recorded in a browser) report an infinite or
      // unknown duration; then there is no timeline to place samples on.
      if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(time) || !point) return;
      if (last && time > last.time && time - last.time <= MAX_GAP) {
        const dt = time - last.time;
        const speed = Math.hypot(point.x - last.x, point.y - last.y, point.z - last.z) / dt;
        const i = Math.min(binCount - 1, Math.max(0, Math.floor((time / duration) * binCount)));
        bins[i] = Math.max(bins[i], speed);
      }
      // A jump backwards (seek, loop) or a long gap is not movement: just restart from here.
      last = { time, x: point.x, y: point.y, z: point.z };
    },

    /** Forget the previous sample (call after seeking so the jump isn't measured). */
    breakSegment() {
      last = null;
    },

    bins: () => bins,

    /** The fastest moment: its speed and the video time it happened at. */
    peak() {
      let speed = 0;
      let index = 0;
      bins.forEach((value, i) => {
        if (value > speed) {
          speed = value;
          index = i;
        }
      });
      return { speed, time: ((index + 0.5) / binCount) * duration };
    },

    reset() {
      bins.fill(0);
      last = null;
    },
  };
}
