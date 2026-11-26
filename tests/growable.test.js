import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { nextCapacity, createGrowableGeometry } from '../src/growable.js';

describe('nextCapacity', () => {
  it('doubles until the items fit, and never passes the maximum', () => {
    expect(nextCapacity(256, 100, 30000)).toBe(256); // already fits
    expect(nextCapacity(256, 300, 30000)).toBe(512);
    expect(nextCapacity(256, 1500, 30000)).toBe(2048);
    expect(nextCapacity(16384, 20000, 30000)).toBe(30000);
  });
});

describe('createGrowableGeometry', () => {
  it('starts small, keeps the data when it grows, and refuses to pass the maximum', () => {
    const points = new THREE.Points(new THREE.BufferGeometry());
    const buffer = createGrowableGeometry(points, { position: 3 }, { initial: 4, max: 10 });
    expect(buffer.attribute('position').count).toBe(4);

    buffer.attribute('position').setXYZ(0, 1, 2, 3);
    buffer.setUsed(1);
    expect(buffer.reserve(6)).toBe(true); // grows to 8
    expect(buffer.attribute('position').count).toBe(8);
    expect(buffer.attribute('position').getX(0)).toBe(1); // old point survived the resize
    expect(points.geometry.drawRange.count).toBe(1);

    expect(buffer.reserve(11)).toBe(false); // over the maximum
  });
});
