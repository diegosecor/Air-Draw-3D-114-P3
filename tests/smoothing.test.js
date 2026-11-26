import { describe, it, expect } from 'vitest';
import { createSmoother, smoothingAlpha } from '../src/smoothing.js';

const FRAME_MS = 40; // 25 fps, like the dance video

/** Deterministic "random" noise in [-1, 1], so the tests always give the same result. */
function noise(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return (s / 4294967296) * 2 - 1;
  };
}

describe('smoothingAlpha', () => {
  it('keeps more of the new value for a higher cutoff or a longer time step', () => {
    expect(smoothingAlpha(10, 0.04)).toBeGreaterThan(smoothingAlpha(1, 0.04));
    expect(smoothingAlpha(1, 0.2)).toBeGreaterThan(smoothingAlpha(1, 0.04));
    expect(smoothingAlpha(1, 0.04)).toBeGreaterThan(0);
    expect(smoothingAlpha(1, 0.04)).toBeLessThan(1);
  });
});

describe('createSmoother', () => {
  it('passes the first point through unchanged', () => {
    expect(createSmoother().filter({ x: 1, y: 2, z: 3 }, 0)).toEqual({ x: 1, y: 2, z: 3 });
  });

  it('removes most of the shake from a point that is holding still', () => {
    const smoother = createSmoother();
    const rand = noise(42);
    let rawShake = 0;
    let smoothShake = 0;
    let previousRaw = null;
    let previousSmooth = null;
    for (let i = 0; i < 200; i++) {
      const raw = { x: 0.2 * rand(), y: 0.2 * rand(), z: 0 };
      const smooth = smoother.filter(raw, i * FRAME_MS);
      if (previousRaw && i > 20) {
        rawShake += Math.hypot(raw.x - previousRaw.x, raw.y - previousRaw.y);
        smoothShake += Math.hypot(smooth.x - previousSmooth.x, smooth.y - previousSmooth.y);
      }
      previousRaw = raw;
      previousSmooth = smooth;
    }
    expect(smoothShake).toBeLessThan(rawShake * 0.4);
  });

  it('keeps up with a fast, steady movement (little lag)', () => {
    const smoother = createSmoother();
    let smooth;
    // Moving right at 10 world units per second.
    for (let i = 0; i <= 50; i++) smooth = smoother.filter({ x: i * 0.4, y: 0, z: 0 }, i * FRAME_MS);
    expect(50 * 0.4 - smooth.x).toBeLessThan(1); // trails the real point by less than 1 unit
  });

  it('removes a one-frame glitch instead of just softening it (median)', () => {
    // Regression from a ball-handling video: a still ankle jumped for one frame.
    const smoother = createSmoother();
    let worst = 0;
    for (let i = 0; i < 30; i++) {
      const x = i === 15 ? 5 : 0; // one bad frame
      worst = Math.max(worst, Math.abs(smoother.filter({ x, y: 0, z: 0 }, i * FRAME_MS).x));
    }
    expect(worst).toBe(0);
  });

  it('does not produce NaN when called twice in the same frame', () => {
    const smoother = createSmoother();
    smoother.filter({ x: 0, y: 0, z: 0 }, 100);
    const again = smoother.filter({ x: 5, y: 0, z: 0 }, 100);
    expect(Number.isFinite(again.x)).toBe(true);
  });

  it('reset starts fresh, so a new stroke does not blend with the old one', () => {
    const smoother = createSmoother();
    smoother.filter({ x: 0, y: 0, z: 0 }, 0);
    smoother.filter({ x: 0, y: 0, z: 0 }, 40);
    smoother.reset();
    expect(smoother.filter({ x: 9, y: 9, z: 9 }, 80)).toEqual({ x: 9, y: 9, z: 9 });
  });
});
