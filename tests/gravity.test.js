import { describe, it, expect } from 'vitest';
import { stepFall, ensureCapacity } from '../src/gravity.js';

const FLOOR = -5;
const DT = 1 / 60;

/** Run the simulation until nothing moves (or give up after 20 s). */
function settle(array, stride, yOffset, count) {
  const velocities = new Float32Array(count);
  let steps = 0;
  while (stepFall(array, stride, yOffset, velocities, count, DT, FLOOR) && steps < 1200) steps += 1;
  return { velocities, seconds: steps * DT };
}

describe('stepFall', () => {
  it('drops floating points to the floor, where they come to rest', () => {
    const positions = new Float32Array([0, 3, 0, 1, 0, 2]); // two points at y = 3 and y = 0
    const { seconds } = settle(positions, 3, 1, 2);
    expect(positions[1]).toBe(FLOOR);
    expect(positions[4]).toBe(FLOOR);
    expect(seconds).toBeLessThan(5); // they settle; they don't bounce forever
  });

  it('only changes the height, never x or z', () => {
    const positions = new Float32Array([4, 3, -2]);
    settle(positions, 3, 1, 1);
    expect(positions[0]).toBe(4);
    expect(positions[2]).toBe(-2);
  });

  it('bounces: just after hitting the floor the point moves up again', () => {
    const positions = new Float32Array([0, FLOOR + 0.5, 0]);
    const velocities = new Float32Array(1);
    let bounced = false;
    for (let i = 0; i < 120; i++) {
      stepFall(positions, 3, 1, velocities, 1, DT, FLOOR);
      if (velocities[0] > 0) bounced = true;
    }
    expect(bounced).toBe(true);
  });

  it('works on instanced-mesh matrices (y is element 13 of 16)', () => {
    const matrix = new Float32Array(16);
    matrix[13] = 2; // translation y
    matrix[12] = 7; // translation x must stay
    settle(matrix, 16, 13, 1);
    expect(matrix[13]).toBe(FLOOR);
    expect(matrix[12]).toBe(7);
  });

  it('reports that nothing moves once everything rests', () => {
    const positions = new Float32Array([0, FLOOR, 0]);
    expect(stepFall(positions, 3, 1, new Float32Array(1), 1, DT, FLOOR)).toBe(false);
  });
});

describe('ensureCapacity', () => {
  it('grows the velocity array and keeps the old values', () => {
    const grown = ensureCapacity(new Float32Array([1, 2]), 5);
    expect(grown.length).toBeGreaterThanOrEqual(5);
    expect([grown[0], grown[1]]).toEqual([1, 2]);
  });
});
