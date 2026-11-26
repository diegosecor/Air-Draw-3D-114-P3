import { describe, it, expect } from 'vitest';
import { resampleSegment } from '../src/stroke.js';

describe('resampleSegment', () => {
  it('places evenly spaced beads along a fast movement', () => {
    const beads = resampleSegment({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 0.25);
    expect(beads.map((b) => b.x)).toEqual([0.25, 0.5, 0.75, 1]);
    expect(beads.every((b) => b.y === 0 && b.z === 0)).toBe(true);
  });

  it('places nothing while the hand moves less than one spacing', () => {
    expect(resampleSegment({ x: 0, y: 0, z: 0 }, { x: 0.05, y: 0.05, z: 0 }, 0.25)).toEqual([]);
  });

  it('works in 3D and keeps the leftover distance for the next frame', () => {
    // Distance is 5 (a 3-4-5 triangle in y/z), so spacing 2 gives two beads
    // and leaves 1 unit that will be covered on the next call.
    const beads = resampleSegment({ x: 0, y: 0, z: 0 }, { x: 0, y: 3, z: 4 }, 2);
    expect(beads).toHaveLength(2);
    expect(beads[1].y).toBeCloseTo(2.4);
    expect(beads[1].z).toBeCloseTo(3.2);
  });
});
