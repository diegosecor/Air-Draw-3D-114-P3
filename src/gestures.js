/**
 * GESTURE DETECTION: intentionally left for the human author to implement.
 *
 * MediaPipe gives 21 landmarks per hand, each { x, y, z } with x and y
 * normalized to [0, 1]. Useful indices:
 *   0 wrist
 *   4 thumb tip     8 index tip     12 middle tip   16 ring tip   20 pinky tip
 *   5 index knuckle (MCP)           9 middle knuckle (MCP)
 *
 * Contract: return true while the thumb tip and index tip are pinched
 * together. main.js starts a stroke when this turns true and ends it when it
 * turns false. Until this is implemented, hold Space to draw.
 *
 * @param {Array<{x: number, y: number, z: number}>} landmarks
 * @returns {boolean}
 */
export function isPinching(landmarks) {
  // TODO: implement
  return false;
}
