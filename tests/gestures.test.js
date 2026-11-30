import { describe, it, expect } from 'vitest';
import { isPinching, pinchRatio, PINCH_THRESHOLD } from '../src/gestures.js';

/**
 * A fake MediaPipe hand: 21 points, all at the palm centre, except the four
 * the gesture uses. `scale` makes the whole hand bigger (as if it were closer
 * to the camera) around the wrist.
 */
function hand({ thumb, index, scale = 1 }) {
  const wrist = { x: 0.5, y: 0.8 };
  const at = (dx, dy) => ({ x: wrist.x + dx * scale, y: wrist.y + dy * scale, z: 0 });
  const points = Array.from({ length: 21 }, () => at(0, -0.06));
  points[0] = at(0, 0); // wrist
  points[9] = at(0, -0.1); // middle knuckle: hand size 0.1
  points[4] = at(...thumb);
  points[8] = at(...index);
  return points;
}

const pinched = { thumb: [-0.02, -0.17], index: [-0.01, -0.17] }; // tips 0.01 apart
const open = { thumb: [-0.08, -0.1], index: [0.03, -0.2] }; // tips ~0.15 apart

describe('isPinching', () => {
  it('is true when the thumb and index tips touch', () => {
    expect(isPinching(hand(pinched))).toBe(true);
  });

  it('is false with the hand open', () => {
    expect(isPinching(hand(open))).toBe(false);
  });

  it('gives the same answer near or far from the camera', () => {
    expect(isPinching(hand({ ...pinched, scale: 2.5 }))).toBe(true);
    expect(isPinching(hand({ ...open, scale: 2.5 }))).toBe(false);
    expect(pinchRatio(hand({ ...pinched, scale: 2.5 }))).toBeCloseTo(pinchRatio(hand(pinched)));
  });

  it('never pinches with missing or degenerate landmarks', () => {
    expect(isPinching(undefined)).toBe(false);
    expect(isPinching([])).toBe(false);
    const flat = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    expect(isPinching(flat)).toBe(false); // hand size 0
  });

  it('switches exactly at the threshold', () => {
    const justUnder = { thumb: [0, -0.17], index: [(PINCH_THRESHOLD - 0.01) * 0.1, -0.17] };
    const justOver = { thumb: [0, -0.17], index: [(PINCH_THRESHOLD + 0.01) * 0.1, -0.17] };
    expect(isPinching(hand(justUnder))).toBe(true);
    expect(isPinching(hand(justOver))).toBe(false);
  });
});
