import { describe, it, expect } from 'vitest';
import {
  estimateDepth,
  palmSize,
  apparentSize,
  bodyImageScale,
  createAutoDepth,
  isValidCalibration,
  DEFAULT_CALIBRATION,
  DEPTH_NEAR,
  DEPTH_FAR,
} from '../src/depth.js';

const ASPECT = 16 / 9;
const { nearPalm, farPalm } = DEFAULT_CALIBRATION;

/**
 * Fake MediaPipe hand: 21 landmarks with the wrist (0) and the middle knuckle
 * (9) `palm` apart (in image-height units), pointing up, centred at (cx, cy).
 */
function makeHand(palm, cx = 0.5, cy = 0.5) {
  const hand = Array.from({ length: 21 }, () => ({ x: cx, y: cy, z: 0 }));
  hand[0] = { x: cx, y: cy + palm / 2, z: 0 };
  hand[9] = { x: cx, y: cy - palm / 2, z: 0 };
  return hand;
}

describe('estimateDepth', () => {
  it('puts a bigger (closer) hand further toward the viewer', () => {
    const far = estimateDepth(makeHand(0.15), ASPECT);
    const near = estimateDepth(makeHand(0.3), ASPECT);
    expect(near).toBeGreaterThan(far);
  });

  it('maps the calibration points to the ends of the depth range and clamps beyond them', () => {
    expect(estimateDepth(makeHand(nearPalm), ASPECT)).toBeCloseTo(DEPTH_NEAR);
    expect(estimateDepth(makeHand(farPalm), ASPECT)).toBeCloseTo(DEPTH_FAR);
    expect(estimateDepth(makeHand(0.9), ASPECT)).toBe(DEPTH_NEAR);
    expect(estimateDepth(makeHand(0.01), ASPECT)).toBe(DEPTH_FAR);
  });

  it('does not change when the hand only moves sideways or up and down', () => {
    const centre = estimateDepth(makeHand(0.2), ASPECT);
    expect(estimateDepth(makeHand(0.2, 0.2, 0.3), ASPECT)).toBeCloseTo(centre);
    expect(estimateDepth(makeHand(0.2, 0.8, 0.7), ASPECT)).toBeCloseTo(centre);
  });

  it('treats distances in the middle as farther than a linear map would', () => {
    // Halfway in apparent size is less than halfway in distance, because
    // size ~ 1 / distance. So z should be past the midpoint of the range.
    const midSize = (nearPalm + farPalm) / 2;
    expect(estimateDepth(makeHand(midSize), ASPECT)).toBeGreaterThan((DEPTH_NEAR + DEPTH_FAR) / 2);
  });

  it('uses a custom calibration, and ignores an invalid one', () => {
    const custom = { nearPalm: 0.25, farPalm: 0.1 };
    expect(estimateDepth(makeHand(0.25), ASPECT, custom)).toBeCloseTo(DEPTH_NEAR);
    // near smaller than far makes no sense, so the defaults are used instead.
    const backwards = { nearPalm: 0.1, farPalm: 0.25 };
    expect(estimateDepth(makeHand(0.2), ASPECT, backwards)).toBeCloseTo(estimateDepth(makeHand(0.2), ASPECT));
  });

  it('returns the drawing plane for missing or degenerate hands', () => {
    expect(estimateDepth(undefined)).toBe(0);
    expect(estimateDepth(makeHand(0), ASPECT)).toBe(0);
  });
});

describe('palmSize', () => {
  it('measures a horizontal palm the same as a vertical one', () => {
    const vertical = makeHand(0.2);
    const horizontal = makeHand(0);
    // 0.2 image heights is 0.2 / aspect image widths.
    horizontal[0] = { x: 0.5, y: 0.5, z: 0 };
    horizontal[9] = { x: 0.5 + 0.2 / ASPECT, y: 0.5, z: 0 };
    expect(palmSize(horizontal, ASPECT)).toBeCloseTo(palmSize(vertical, ASPECT));
  });
});

describe('apparentSize', () => {
  it('measures the eye distance for the face and the shoulder width for the body', () => {
    const face = [];
    face[33] = { x: 0.45, y: 0.4 };
    face[263] = { x: 0.55, y: 0.4 };
    expect(apparentSize('face', face, 1)).toBeCloseTo(0.1);

    const body = [];
    body[11] = { x: 0.6, y: 0.5 };
    body[12] = { x: 0.4, y: 0.5 };
    expect(apparentSize('body', body, 1)).toBeCloseTo(0.2);
  });

  it('returns 0 when the landmarks are missing', () => {
    expect(apparentSize('face', [], 1)).toBe(0);
  });

  /** Body facing the camera, or turned sideways (shoulders overlap), same distance. */
  const body = (shoulderWidth, hipVisibility = 1) => {
    const b = [];
    b[11] = { x: 0.5 - shoulderWidth / 2, y: 0.3, visibility: 1 };
    b[12] = { x: 0.5 + shoulderWidth / 2, y: 0.3, visibility: 1 };
    b[23] = { x: 0.47, y: 0.6, visibility: hipVisibility };
    b[24] = { x: 0.53, y: 0.6, visibility: hipVisibility };
    return b;
  };

  it('keeps a turning body at the same size (the torso length does not change when you spin)', () => {
    // Regression from a dance video: shoulder width alone changed 5x while spinning.
    const facing = apparentSize('body', body(0.2), 1);
    const sideways = apparentSize('body', body(0.03), 1);
    expect(sideways).toBeCloseTo(facing, 1);
  });

  it('falls back to the shoulders when the hips are off-screen', () => {
    expect(apparentSize('body', body(0.2, 0.1), 1)).toBeCloseTo(0.2);
  });

  it('keeps a face at the same size when the head turns', () => {
    const face = (eyeDistance) => {
      const f = [];
      f[33] = { x: 0.5 - eyeDistance / 2, y: 0.4 };
      f[263] = { x: 0.5 + eyeDistance / 2, y: 0.4 };
      f[10] = { x: 0.5, y: 0.3 };
      f[152] = { x: 0.5, y: 0.5 };
      return f;
    };
    expect(apparentSize('face', face(0.02), 1)).toBeCloseTo(apparentSize('face', face(0.1), 1), 2);
  });
});

describe('createAutoDepth', () => {
  /** Feed the same size many frames in a row so the smoothing settles. */
  const settle = (auto, size, frames = 60) => {
    let z = 0;
    for (let i = 0; i < frames; i++) z = auto.update(size);
    return z;
  };

  it('learns the range from movement and then uses the whole depth range', () => {
    const auto = createAutoDepth();
    settle(auto, 0.1); // far
    settle(auto, 0.3); // near
    expect(settle(auto, 0.3)).toBeCloseTo(DEPTH_NEAR, 0);
    expect(settle(auto, 0.1)).toBeCloseTo(DEPTH_FAR, 0);
  });

  it('does not swing across the whole range on small wobbles at the start', () => {
    const auto = createAutoDepth();
    settle(auto, 0.2);
    const z = settle(auto, 0.21); // 5% bigger: a wobble, not a real move
    expect(Math.abs(z)).toBeLessThan(DEPTH_NEAR / 2);
  });

  it('smooths sudden jumps instead of following them in one frame', () => {
    const auto = createAutoDepth();
    settle(auto, 0.1);
    settle(auto, 0.3);
    settle(auto, 0.1);
    const firstFrame = auto.update(0.3);
    expect(firstFrame).toBeLessThan(DEPTH_NEAR * 0.5);
  });

  it('ignores a single bad frame thanks to the median', () => {
    const auto = createAutoDepth();
    settle(auto, 0.1);
    settle(auto, 0.3);
    const steady = settle(auto, 0.2);
    const afterGlitch = auto.update(0.05); // one frame says "very far"
    expect(Math.abs(afterGlitch - steady)).toBeLessThan(0.01);
  });

  it('behaves the same at 30 and at 60 frames per second (smoothing is in seconds)', () => {
    const run = (fps) => {
      const auto = createAutoDepth({ tau: 0.5, windowSec: 0.5 });
      let z = 0;
      let t = 0;
      for (; t < 3000; t += 1000 / fps) z = auto.update(t < 1000 ? 0.1 : t < 2000 ? 0.3 : 0.2, t);
      return z;
    };
    expect(run(60)).toBeCloseTo(run(30), 0);
  });

  it('reset forgets the learned range', () => {
    const auto = createAutoDepth();
    settle(auto, 0.1);
    settle(auto, 0.3);
    auto.reset();
    expect(auto.range()).toBeNull();
  });
});

describe('isValidCalibration', () => {
  it('requires near to be bigger than far, and both to be positive numbers', () => {
    expect(isValidCalibration(DEFAULT_CALIBRATION)).toBe(true);
    expect(isValidCalibration({ nearPalm: 0.2, farPalm: 0.2 })).toBe(false);
    expect(isValidCalibration({ nearPalm: 0.2, farPalm: 0 })).toBe(false);
    expect(isValidCalibration({ nearPalm: 'big', farPalm: 0.1 })).toBe(false);
    expect(isValidCalibration(null)).toBe(false);
  });
});

describe('bodyImageScale', () => {
  /** A body whose 3D skeleton is 0.4 m wide and 0.5 m tall in the torso, seen at some size in the image. */
  const pose = (imageScale, turn = 1) => {
    const world = [];
    const image = [];
    const put = (i, x, y) => {
      world[i] = { x: x * turn, y, z: 0 };
      image[i] = { x: 0.5 + x * turn * imageScale, y: 0.5 + y * imageScale, visibility: 1 };
    };
    put(11, -0.2, -0.5);
    put(12, 0.2, -0.5);
    put(23, -0.12, 0);
    put(24, 0.12, 0);
    return { image, world };
  };

  it('measures image heights per metre (bigger = closer)', () => {
    const near = pose(0.6);
    const far = pose(0.3);
    expect(bodyImageScale(near.image, near.world, 1)).toBeCloseTo(0.6);
    expect(bodyImageScale(far.image, far.world, 1)).toBeCloseTo(0.3);
  });

  it('does not change when the person turns (image and 3D widths shrink together)', () => {
    const facing = pose(0.5, 1);
    const turned = pose(0.5, 0.2);
    expect(bodyImageScale(turned.image, turned.world, 1)).toBeCloseTo(bodyImageScale(facing.image, facing.world, 1));
  });

  it('returns 0 without a 3D skeleton', () => {
    expect(bodyImageScale(pose(0.5).image, undefined, 1)).toBe(0);
  });
});
