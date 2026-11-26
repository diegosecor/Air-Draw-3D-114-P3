import { describe, it, expect } from 'vitest';
import {
  SHOTS,
  SHOT_KEYS,
  LENSES,
  DEFAULT_LENS,
  fovForLens,
  framingAt,
  distanceForFraming,
  distanceLimits,
  MAX_DISTANCE,
  createMove,
  lensKeys,
  homeKeys,
  handheldShake,
} from '../src/shots.js';

/** The app's starting view: camera at (0, 3.5, 22) looking at (0, -0.5, 0). */
const HOME = {
  az: 0,
  el: (Math.atan2(4, 22) * 180) / Math.PI,
  distance: Math.hypot(4, 22),
  lens: DEFAULT_LENS,
  target: { x: 0, y: -0.5, z: 0 },
};

/** Sample a move every 50 ms, end included. */
function samples(move) {
  const poses = [];
  for (let t = 0; t < move.duration; t += 0.05) poses.push(move.poseAt(t));
  poses.push(move.poseAt(move.duration));
  return poses;
}

describe('lenses', () => {
  it('gives a full-frame camera its usual field of view', () => {
    expect(fovForLens(35)).toBeCloseTo(37.85, 1);
    expect(fovForLens(200)).toBeLessThan(fovForLens(85));
    expect(fovForLens(16)).toBeGreaterThan(fovForLens(35));
  });

  it('converts between distance and framing both ways', () => {
    expect(distanceForFraming(framingAt(22, 85), 85)).toBeCloseTo(22);
    // Twice the focal length needs twice the distance to show the same thing.
    expect(distanceForFraming(5, 70)).toBeCloseTo(2 * distanceForFraming(5, 35));
  });

  it('always allows the current distance, so a lens switch never makes the view jump', () => {
    const tele = distanceLimits(200, 125);
    expect(tele.min).toBeLessThanOrEqual(125);
    expect(tele.max).toBeGreaterThanOrEqual(125);
    const zoomedIn = distanceLimits(140, 22); // stopped in the middle of a crash zoom
    expect(zoomedIn.min).toBeLessThanOrEqual(22);
  });

  it('never lets the wheel zoom out past what the camera can see', () => {
    expect(distanceLimits(200, 125).max).toBe(MAX_DISTANCE);
    expect(distanceLimits(800, 22).max).toBe(MAX_DISTANCE);
    expect(distanceLimits(35, 22).max).toBe(45);
  });

  it('a lens change moves the camera so the drawing keeps its size', () => {
    const move = createMove(lensKeys(85), HOME);
    const end = move.poseAt(move.duration);
    expect(end.focal).toBeCloseTo(85);
    expect(end.distance).toBeCloseTo((HOME.distance * 85) / 35);
    for (const pose of samples(move)) {
      expect(framingAt(pose.distance, pose.focal)).toBeCloseTo(framingAt(HOME.distance, HOME.lens));
    }
  });
});

describe('camera moves', () => {
  it('has a name and keyframes in time order for every move', () => {
    expect(SHOT_KEYS.length).toBe(8); // keys 1-8
    for (const key of SHOT_KEYS) {
      expect(typeof SHOTS[key].name).toBe('string');
      const times = SHOTS[key].keys.map((k) => k.t);
      expect([...times].sort((a, b) => a - b)).toEqual(times);
    }
  });

  for (const key of SHOT_KEYS) {
    for (const lens of LENSES.map((l) => l.mm)) {
      it(`${key} with a ${lens} mm lens starts where the camera is, stays in range and ends on the same lens`, () => {
        const start = { ...HOME, distance: distanceForFraming(framingAt(HOME.distance, 35), lens), lens };
        const move = createMove(SHOTS[key].keys, start);
        const first = move.poseAt(0);
        expect(first.az).toBeCloseTo(start.az);
        expect(first.el).toBeCloseTo(start.el);
        expect(first.distance).toBeCloseTo(start.distance);
        expect(first.focal).toBeCloseTo(start.lens);
        for (const pose of samples(move)) {
          for (const value of [pose.az, pose.el, pose.distance, pose.fov]) expect(Number.isFinite(value)).toBe(true);
          expect(pose.el).toBeGreaterThanOrEqual(-10);
          expect(pose.el).toBeLessThanOrEqual(88);
          expect(pose.distance).toBeGreaterThan(2);
          // The whole floor (14 units around the target) stays inside the camera's far plane (200).
          expect(pose.distance + 15).toBeLessThan(200);
        }
        // So the lens picked in the menu is still the one in use afterwards.
        expect(move.poseAt(move.duration).focal).toBeCloseTo(lens);
      });
    }
  }

  it('orbit makes one full turn and ends where it started', () => {
    const move = createMove(SHOTS.orbit.keys, HOME);
    expect(move.poseAt(move.duration).az - HOME.az).toBeCloseTo(360);
    expect(move.poseAt(move.duration / 2).az - HOME.az).toBeCloseTo(180);
    expect(move.poseAt(move.duration).distance).toBeCloseTo(HOME.distance);
  });

  it('push in moves the camera closer without changing the lens', () => {
    const move = createMove(SHOTS.push.keys, HOME);
    const end = move.poseAt(move.duration);
    expect(end.distance).toBeCloseTo(HOME.distance * 0.45);
    expect(end.focal).toBeCloseTo(HOME.lens);
  });

  it('crash zoom narrows the view without moving the camera', () => {
    const move = createMove(SHOTS.crash.keys, HOME);
    for (const pose of samples(move)) expect(pose.distance).toBeCloseTo(HOME.distance);
    const zoomed = move.poseAt(1);
    expect(zoomed.focal).toBeCloseTo(HOME.lens * 4);
    expect(zoomed.fov).toBeLessThan(fovForLens(HOME.lens) / 3);
  });

  it('vertigo keeps the drawing the same size while the camera rushes in', () => {
    const move = createMove(SHOTS.vertigo.keys, HOME);
    const framing = framingAt(HOME.distance, HOME.lens);
    for (const pose of samples(move)) expect(framingAt(pose.distance, pose.focal)).toBeCloseTo(framing);
    const tele = move.poseAt(1.2);
    const wide = move.poseAt(5.7);
    expect(tele.focal).toBeCloseTo(85);
    expect(wide.focal).toBeCloseTo(16);
    expect(wide.distance).toBeLessThan(tele.distance / 4);
  });

  it('flyby comes back to where it started', () => {
    const move = createMove(SHOTS.flyby.keys, HOME);
    const end = move.poseAt(move.duration);
    expect(end.az).toBeCloseTo(HOME.az);
    expect(end.el).toBeCloseTo(HOME.el);
    expect(end.distance).toBeCloseTo(HOME.distance);
  });

  it('holds the first and last pose outside the move', () => {
    const move = createMove(SHOTS.push.keys, HOME);
    expect(move.poseAt(-1)).toEqual(move.poseAt(0));
    expect(move.poseAt(move.duration + 5)).toEqual(move.poseAt(move.duration));
  });
});

describe('reset view', () => {
  it('goes back home from anywhere, lens and target included', () => {
    const lost = { az: 130, el: 60, distance: 90, lens: 200, target: { x: 3, y: 2, z: -1 } };
    const move = createMove(homeKeys(lost, HOME), lost);
    const end = move.poseAt(move.duration);
    expect(end.el).toBeCloseTo(HOME.el);
    expect(end.distance).toBeCloseTo(HOME.distance);
    expect(end.focal).toBeCloseTo(HOME.lens);
    expect(end.target).toEqual(HOME.target);
    expect((((end.az - HOME.az) % 360) + 360) % 360).toBeCloseTo(0);
  });

  it('turns the short way round', () => {
    const start = { ...HOME, az: 350 };
    const move = createMove(homeKeys(start, HOME), start);
    expect(move.poseAt(move.duration).az).toBeCloseTo(360); // +10 degrees, not -350
  });
});

describe('handheld shake', () => {
  it('is small and keeps moving', () => {
    const a = handheldShake(1);
    const b = handheldShake(1.5);
    for (const value of Object.values(a)) expect(Math.abs(value)).toBeLessThan(0.5);
    expect(a).not.toEqual(b);
  });
});
