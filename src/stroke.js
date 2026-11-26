/**
 * Strokes are drawn as a chain of evenly spaced "beads" (small 3D spheres).
 * The hand moves a different distance every frame, so instead of placing one
 * bead per frame we walk along the segment from the last bead to the new
 * fingertip position and drop a bead every `spacing` units. Fast movements
 * then stay continuous, and holding still does not pile up beads.
 *
 * @param {{x: number, y: number, z: number}} from  position of the last bead
 * @param {{x: number, y: number, z: number}} to    new fingertip position
 * @param {number} spacing  distance between beads in world units
 * @returns {Array<{x: number, y: number, z: number}>} new bead positions, in order
 *   (empty if `to` is closer than `spacing`). The last one becomes the next `from`.
 */
export function resampleSegment(from, to, spacing) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dy, dz);
  if (!(spacing > 0) || distance < spacing) return [];

  const steps = Math.floor(distance / spacing);
  const beads = [];
  for (let i = 1; i <= steps; i++) {
    const t = (i * spacing) / distance;
    beads.push({ x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t });
  }
  return beads;
}
