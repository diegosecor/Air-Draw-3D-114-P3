import { describe, it, expect } from 'vitest';
import { paletteMix, PALETTES } from '../src/palettes.js';

describe('paletteMix', () => {
  it('spark mode stays near the main colour most of the time', () => {
    expect(paletteMix('spark', 0, 0.5)).toBeCloseTo(0.0625);
    expect(paletteMix('spark', 0, 0.99)).toBeGreaterThan(0.9);
  });

  it('height mode follows the height of the point and stays in [0, 1]', () => {
    expect(paletteMix('height', -5, 0.5)).toBe(0);
    expect(paletteMix('height', 0, 0.5)).toBeCloseTo(0.5);
    expect(paletteMix('height', 5, 0.5)).toBe(1);
    expect(paletteMix('height', 20, 0.99)).toBe(1);
    expect(paletteMix('height', -20, 0)).toBe(0);
  });

  it('mix mode is just the random value', () => {
    expect(paletteMix('mix', 3, 0.3)).toBe(0.3);
  });

  it('every palette defines two colours, a mode and a background gradient', () => {
    for (const palette of Object.values(PALETTES)) {
      expect(palette.a).toMatch(/^#[0-9a-f]{6}$/i);
      expect(palette.b).toMatch(/^#[0-9a-f]{6}$/i);
      expect(['spark', 'mix', 'height']).toContain(palette.mode);
      expect(palette.background).toHaveLength(2);
    }
  });
});
