import { describe, it, expect } from 'vitest';
import { landmarkToWorld, planeForAspect, skeletonToWorld } from '../src/mapping.js';

describe('landmarkToWorld', () => {
  const plane = { width: 16, height: 9 };

  it('maps the centre of the camera image to the origin', () => {
    expect(landmarkToWorld({ x: 0.5, y: 0.5 }, plane)).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('mirrors x and flips y, so the image top-left lands at world top-right', () => {
    // Image x=0 is the camera's left, which is the user's right in a mirror view.
    expect(landmarkToWorld({ x: 0, y: 0 }, plane)).toEqual({ x: 8, y: 4.5, z: 0 });
    expect(landmarkToWorld({ x: 1, y: 1 }, plane)).toEqual({ x: -8, y: -4.5, z: 0 });
  });

  it('passes the depth through as z', () => {
    expect(landmarkToWorld({ x: 0.5, y: 0.5 }, plane, 2.5).z).toBe(2.5);
  });

  it('moves joints that are closer to the camera than the wrist toward the viewer', () => {
    // MediaPipe z = -0.1 means "closer than the wrist by 0.1 image widths".
    const fingertip = landmarkToWorld({ x: 0.5, y: 0.5, z: -0.1 }, plane, 2);
    expect(fingertip.z).toBeCloseTo(2 + 0.1 * plane.width);
  });

  it('does not mirror x for a loaded video', () => {
    expect(landmarkToWorld({ x: 0, y: 0.5 }, plane, 0, 1, false).x).toBe(-8);
    expect(landmarkToWorld({ x: 0, y: 0.5 }, plane, 0, 1, true).x).toBe(8);
  });

  it('can tone down the landmark z (MediaPipe exaggerates it for the body)', () => {
    const wrist = landmarkToWorld({ x: 0.5, y: 0.5, z: -0.5 }, plane, 0, 0.4);
    expect(wrist.z).toBeCloseTo(0.5 * plane.width * 0.4);
  });
});

describe('planeForAspect', () => {
  it('keeps the camera aspect ratio', () => {
    const { width, height } = planeForAspect(16 / 9, 9);
    expect(height).toBe(9);
    expect(width).toBeCloseTo(16);
  });

  it('falls back to 16:9 when the video size is not known yet', () => {
    // video.videoWidth / video.videoHeight is 0 / 0 = NaN before metadata loads.
    expect(planeForAspect(NaN, 9).width).toBeCloseTo(16);
  });
});

describe('skeletonToWorld', () => {
  const plane = { width: 16, height: 10 };
  const image = [
    { x: 0.5, y: 0.5, z: 0.3 }, // hips (image z is ignored when the 3D skeleton is given)
    { x: 0.6, y: 0.4, z: -0.9 }, // a wrist
  ];
  const world = [
    { x: 0, y: 0, z: 0 }, // hips are the origin of the 3D skeleton
    { x: 0.2, y: -0.2, z: -0.4 }, // wrist 40 cm closer to the camera than the hips
  ];

  it('gives each joint its real depth from the 3D skeleton, at the same scale as x and y', () => {
    // 0.5 image heights per metre, image height = 10 units -> 5 units per metre.
    const [hips, wrist] = skeletonToWorld(image, plane, { depth: 2, world, imageHeightsPerMetre: 0.5 });
    expect(hips.z).toBeCloseTo(2);
    expect(wrist.z).toBeCloseTo(2 + 0.4 * 5); // 40 cm toward the viewer = 2 units
    expect(wrist.x).toBeCloseTo(landmarkToWorld(image[1], plane).x); // x/y still follow the image
  });

  it('falls back to the image z when there is no 3D skeleton', () => {
    const [, wrist] = skeletonToWorld(image, plane, { depth: 0, zScale: 0.5 });
    expect(wrist.z).toBeCloseTo(0.9 * plane.width * 0.5);
  });
});

describe('skeletonToWorld with an anchor', () => {
  it('puts the anchor joints exactly at the given depth and keeps the rest relative to them', () => {
    const plane = { width: 16, height: 10 };
    const image = [{ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.9 }]; // hips, ankle
    const world = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0.9, z: 0.1 }]; // hips swayed 10 cm forward of the feet
    const [hips, ankle] = skeletonToWorld(image, plane, { depth: 3, world, imageHeightsPerMetre: 0.5, anchor: [1] });
    expect(ankle.z).toBeCloseTo(3); // the planted foot stays at the body's depth
    expect(hips.z).toBeCloseTo(3 + 0.1 * 5); // hips 10 cm toward the viewer = 0.5 units
  });
});
