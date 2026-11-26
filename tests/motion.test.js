import { describe, it, expect } from 'vitest';
import { createMotionTimeline } from '../src/motion.js';

describe('createMotionTimeline', () => {
  it('measures speed in world units per second and puts it in the right bin', () => {
    const motion = createMotionTimeline(10, 10); // 1-second bins
    motion.record(2.0, { x: 0, y: 0, z: 0 });
    motion.record(2.1, { x: 0.3, y: 0.4, z: 0 }); // moved 0.5 in 0.1 s
    expect(motion.bins()[2]).toBeCloseTo(5);
    expect(motion.bins()[3]).toBe(0);
  });

  it('does not count a seek or a loop back to the start as movement', () => {
    const motion = createMotionTimeline(10, 10);
    motion.record(9.9, { x: 0, y: 0, z: 0 });
    motion.record(0.0, { x: 50, y: 0, z: 0 }); // video looped: backwards in time
    motion.record(5.0, { x: -50, y: 0, z: 0 }); // seek forward: too long a gap
    expect(Math.max(...motion.bins())).toBe(0);
  });

  it('finds the fastest moment', () => {
    const motion = createMotionTimeline(4, 4);
    motion.record(0.5, { x: 0, y: 0, z: 0 });
    motion.record(0.6, { x: 0.1, y: 0, z: 0 }); // speed 1 in bin 0
    motion.record(2.5, { x: 0, y: 0, z: 0 });
    motion.record(2.6, { x: 0, y: 0, z: 0.8 }); // speed 8 in bin 2
    const peak = motion.peak();
    expect(peak.speed).toBeCloseTo(8);
    expect(peak.time).toBeCloseTo(2.5);
  });

  it('ignores bad input instead of breaking', () => {
    const motion = createMotionTimeline(0, 10); // duration unknown yet
    expect(() => motion.record(1, { x: 0, y: 0, z: 0 })).not.toThrow();
    expect(() => createMotionTimeline(5).record(NaN, null)).not.toThrow();
  });

  it('records nothing when the video reports an infinite duration', () => {
    // Regression: everything used to pile up in the first bin.
    const motion = createMotionTimeline(Infinity, 10);
    motion.record(1.0, { x: 0, y: 0, z: 0 });
    motion.record(1.1, { x: 1, y: 0, z: 0 });
    expect(Math.max(...motion.bins())).toBe(0);
  });

  it('reset clears the chart', () => {
    const motion = createMotionTimeline(10, 10);
    motion.record(1.0, { x: 0, y: 0, z: 0 });
    motion.record(1.1, { x: 1, y: 0, z: 0 });
    motion.reset();
    expect(Math.max(...motion.bins())).toBe(0);
  });
});
