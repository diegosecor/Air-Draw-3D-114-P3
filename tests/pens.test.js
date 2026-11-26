import { describe, it, expect, beforeEach } from 'vitest';
import { createPens } from '../src/pens.js';

/** Fake strokes that just record their points, and a smoother that records resets. */
let strokes;
let resets;
let pens;

beforeEach(() => {
  strokes = [];
  resets = 0;
  pens = createPens({
    startStroke: () => {
      const stroke = { points: [] };
      strokes.push(stroke);
      return stroke;
    },
    addPoint: (stroke, point) => stroke.points.push(point),
    createSmoother: () => ({
      filter: (point) => ({ ...point, smoothed: true }),
      reset: () => {
        resets += 1;
      },
    }),
  });
});

const p = (x) => ({ x, y: 0, z: 0 });

/** Simulate one video frame in which `key` is tracked at `point`. */
function frame(key, point, drawing) {
  pens.beginFrame();
  const result = key ? pens.feed(key, point, 0, drawing) : null;
  pens.endFrame();
  return result;
}

describe('createPens', () => {
  it('draws one continuous stroke while drawing is on', () => {
    frame('hand1:8', p(0), true);
    frame('hand1:8', p(1), true);
    frame('hand1:8', p(2), true);
    expect(strokes).toHaveLength(1);
    expect(strokes[0].points.map((pt) => pt.x)).toEqual([0, 1, 2]);
    expect(strokes[0].points[0].smoothed).toBe(true); // strokes get the smoothed point
  });

  it('draws nothing while drawing is off, and starts a fresh stroke when it turns back on', () => {
    frame('hand1:8', p(0), false);
    expect(strokes).toHaveLength(0);
    frame('hand1:8', p(1), true);
    frame('hand1:8', p(2), false);
    frame('hand1:8', p(3), true);
    expect(strokes).toHaveLength(2);
    expect(strokes[1].points.map((pt) => pt.x)).toEqual([3]);
    expect(resets).toBe(2); // the smoother is reset at the start of each stroke
  });

  it('ends the stroke when the landmark leaves the view', () => {
    frame('hand1:8', p(0), true);
    frame(null); // hand not detected this frame
    frame('hand1:8', p(5), true);
    expect(strokes).toHaveLength(2);
  });

  it('gives every landmark its own stroke', () => {
    pens.beginFrame();
    pens.feed('body:15', p(0), 0, true);
    pens.feed('body:16', p(9), 0, true);
    pens.endFrame();
    expect(strokes).toHaveLength(2);
  });

  it('cuts the stroke when a landmark teleports (a bad detection), but not on normal movement', () => {
    frame('body:16', p(0), true);
    frame('body:16', p(1), true); // normal movement: same stroke
    frame('body:16', p(9), true); // jumped 8 units in one frame: glitch
    frame('body:16', p(9.5), true);
    expect(strokes).toHaveLength(2);
    expect(strokes[0].points.map((pt) => pt.x)).toEqual([0, 1]);
    expect(strokes[1].points.map((pt) => pt.x)).toEqual([9, 9.5]);
  });

  it('endAll makes the next point start a new stroke', () => {
    frame('face:1', p(0), true);
    pens.endAll();
    frame('face:1', p(1), true);
    expect(strokes).toHaveLength(2);
  });
});
