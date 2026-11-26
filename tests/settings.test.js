import { describe, it, expect } from 'vitest';
import { parseSettings, loadSettings, saveSettings, defaultSettings, clampSetting } from '../src/settings.js';

/** Minimal stand-in for window.localStorage. */
function fakeStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

describe('parseSettings', () => {
  it('falls back to the defaults for missing or corrupted saves', () => {
    expect(parseSettings(null)).toEqual(defaultSettings());
    expect(parseSettings('{not json')).toEqual(defaultSettings());
    expect(parseSettings('"a string"')).toEqual(defaultSettings());
  });

  it('keeps valid values and ignores wrong types, unknown keys and out-of-range ones', () => {
    const settings = parseSettings(
      JSON.stringify({
        sources: { face: true, body: 'yes', tail: true },
        points: { face: { eyes: true }, body: { knees: 1 } },
        calibration: { nearPalm: 0.1, farPalm: 0.3 }, // backwards, so ignored
        brush: 'filaments',
        palette: 'vaporwave', // unknown, so ignored
        filter: 'ascii',
        asciiSize: 99, // out of range, so ignored
        brushSize: 1.5,
        flow: 'sideways', // unknown, so ignored
        depthFrom: 'flat',
        echo: true,
      }),
    );
    expect(settings.flow).toBe('off');
    expect(settings.depthFrom).toBe('flat');
    expect(settings.echo).toBe(true);
    expect(settings.sources).toEqual({ hands: true, face: true, body: false });
    expect(settings.points.face.eyes).toBe(true);
    expect(settings.points.body.knees).toBe(false);
    expect(settings.calibration).toEqual(defaultSettings().calibration);
    expect(settings.brush).toBe('filaments');
    expect(settings.palette).toBe('laser');
    expect(settings.filter).toBe('ascii');
    expect(settings.asciiSize).toBe(defaultSettings().asciiSize);
    expect(settings.brushSize).toBe(1.5);
  });
});

describe('saveSettings / loadSettings', () => {
  it('round-trips through storage', () => {
    const storage = fakeStorage();
    const settings = defaultSettings();
    settings.sources.body = true;
    settings.points.hands.middle = true;
    settings.calibration = { nearPalm: 0.3, farPalm: 0.1 };
    settings.palette = 'aurora';
    saveSettings(settings, storage);
    expect(loadSettings(storage)).toEqual(settings);
  });

  it('still works when storage is blocked', () => {
    const blocked = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('SecurityError');
      },
    };
    expect(() => saveSettings(defaultSettings(), blocked)).not.toThrow();
    expect(loadSettings(blocked)).toEqual(defaultSettings());
  });
});

describe('clampSetting', () => {
  it('keeps slider values inside their range', () => {
    expect(clampSetting('pixelSize', 1)).toBe(2);
    expect(clampSetting('pixelSize', 50)).toBe(12);
    expect(clampSetting('asciiSize', 8)).toBe(8);
  });
});
