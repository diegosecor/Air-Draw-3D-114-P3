/**
 * PINCH GESTURE: draw while the thumb and index fingertips touch.
 * Written by Claude Code (AI) at the author's request; see prompt_log.md.
 * The threshold (PINCH_THRESHOLD) is meant to be calibrated by hand.
 *
 * MediaPipe gives 21 landmarks per hand, each { x, y, z } with x and y
 * normalized to [0, 1] across the camera image. Indices used here:
 *   0 wrist      9 middle-finger knuckle (MCP)
 *   4 thumb tip  8 index tip
 *
 * The gap between the two fingertips can't be compared with a fixed number:
 * a hand close to the camera looks bigger, so every distance on it grows.
 * Dividing the gap by the size of the hand (wrist to middle knuckle, which
 * doesn't change when the fingers move) gives a ratio that stays the same
 * near or far: about 1-1.5 with the hand open, about 0.1-0.2 when pinching.
 *
 * Only x and y are used: MediaPipe's z for hands is relative and noisy.
 * main.js draws with a hand while this returns true, even if DRAW is off.
 */

/** Below this gap/hand-size ratio the fingers count as pinched. */
export const PINCH_THRESHOLD = 0.35;

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const MIDDLE_KNUCKLE = 9;

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Gap between the thumb and index tips, measured in hand sizes.
 * @param {Array<{x: number, y: number, z: number}>} landmarks
 * @returns {number} NaN if the hand is incomplete
 */
export function pinchRatio(landmarks) {
  const wrist = landmarks?.[WRIST];
  const knuckle = landmarks?.[MIDDLE_KNUCKLE];
  const thumb = landmarks?.[THUMB_TIP];
  const index = landmarks?.[INDEX_TIP];
  if (!wrist || !knuckle || !thumb || !index) return NaN;
  const handSize = distance(wrist, knuckle);
  if (handSize === 0) return NaN;
  return distance(thumb, index) / handSize;
}

/**
 * True while the thumb tip and index tip are pinched together.
 * @param {Array<{x: number, y: number, z: number}>} landmarks
 * @returns {boolean}
 */
export function isPinching(landmarks) {
  return pinchRatio(landmarks) < PINCH_THRESHOLD; // NaN < x is false: incomplete hands never pinch
}
