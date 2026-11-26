import { describe, it, expect } from 'vitest';
import { activeDrawPoints, ensureDrawPoints, createVisibilityGate, handLabel } from '../src/sources.js';
import { defaultSettings } from '../src/settings.js';

describe('activeDrawPoints', () => {
  it('returns the landmark index of each enabled finger', () => {
    const settings = defaultSettings();
    settings.points.hands = { thumb: true, index: true, middle: false, ring: false, pinky: true };
    expect(activeDrawPoints(settings, 'hands').map((p) => p.index)).toEqual([4, 8, 20]);
  });

  it('expands paired options into both sides of the body', () => {
    const settings = defaultSettings();
    settings.points.body = { head: false, wrists: true, elbows: false, knees: false, ankles: true };
    expect(activeDrawPoints(settings, 'body')).toEqual([
      { option: 'wrists', index: 15 },
      { option: 'wrists', index: 16 },
      { option: 'ankles', index: 27 },
      { option: 'ankles', index: 28 },
    ]);
  });

  it('returns nothing when no point of that source is enabled', () => {
    const settings = defaultSettings();
    settings.points.face = { nose: false, eyes: false, mouth: false, chin: false };
    expect(activeDrawPoints(settings, 'face')).toEqual([]);
  });
});

describe('ensureDrawPoints', () => {
  it('switches on the index finger when hands are tracked but no finger is selected', () => {
    const settings = defaultSettings();
    settings.points.hands.index = false;
    expect(ensureDrawPoints(settings)).toEqual(['Index']);
    expect(settings.points.hands.index).toBe(true);
  });

  it('leaves an existing choice alone, and ignores sources that are off', () => {
    const settings = defaultSettings();
    settings.points.hands = { thumb: false, index: false, middle: false, ring: true, pinky: false };
    settings.points.body = { head: false, wrists: false, elbows: false, knees: false, ankles: false };
    expect(ensureDrawPoints(settings)).toEqual([]); // body is off by default
    expect(settings.points.hands.index).toBe(false);
    expect(settings.points.body.wrists).toBe(false);
  });
});

describe('createVisibilityGate', () => {
  const point = (visibility) => ({ x: 0.5, y: 0.5, z: 0, visibility });

  it('lets hand and face landmarks draw even though MediaPipe reports visibility 0 for them', () => {
    // Regression: real hand landmarks come with visibility: 0, and filtering
    // on it made the index finger never draw.
    const gate = createVisibilityGate();
    expect(gate.update('hand1:8', 'hands', point(0))).toBe(true);
    expect(gate.update('face:1', 'face', point(0))).toBe(true);
  });

  it('does not start drawing with a body point that is probably off-screen', () => {
    const gate = createVisibilityGate();
    expect(gate.update('body:27', 'body', point(0.1))).toBe(false);
    expect(gate.update('body:27', 'body', point(0.9))).toBe(true);
  });

  it('keeps drawing through short flickers, and stops after staying hidden', () => {
    // Regression from a dance video: a wrist swinging behind the body flickers.
    const gate = createVisibilityGate({ holdFrames: 3 });
    expect(gate.update('body:15', 'body', point(0.9))).toBe(true);
    expect(gate.update('body:15', 'body', point(0.1))).toBe(true); // hidden 1 frame
    expect(gate.update('body:15', 'body', point(0.4))).toBe(true); // in between: still drawing
    expect(gate.update('body:15', 'body', point(0.1))).toBe(true); // hidden 1
    expect(gate.update('body:15', 'body', point(0.1))).toBe(true); // hidden 2
    expect(gate.update('body:15', 'body', point(0.1))).toBe(false); // hidden 3: stop
  });

  it('never draws a missing landmark', () => {
    expect(createVisibilityGate().update('hand1:8', 'hands', undefined)).toBe(false);
  });
});

describe('handLabel', () => {
  const left = [{ categoryName: 'Left' }];
  const right = [{ categoryName: 'Right' }];

  it('uses the label MediaPipe gives', () => {
    expect(handLabel(left, new Set())).toBe('Left');
    expect(handLabel(right, new Set())).toBe('Right');
  });

  it('never gives two hands in the same frame the same label', () => {
    const used = new Set();
    expect(handLabel(right, used)).toBe('Right');
    expect(handLabel(right, used)).toBe('Left');
  });
});
