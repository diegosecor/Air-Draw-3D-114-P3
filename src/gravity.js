/**
 * Gravity for the drawing: every element (particle, line vertex, plate) falls
 * to the floor, bounces a little and comes to rest.
 *
 * Works directly on the typed arrays the GPU buffers use, so it can move
 * hundreds of thousands of points per frame without creating objects:
 *   - point / line positions are stored x, y, z, x, y, z, ...  (stride 3, y at 1)
 *   - instanced-mesh matrices are 16 numbers each, with y at 13
 */

/** World units per second squared. Real gravity at this scene's scale would be
 * ~57 (a person is ~10 units tall), which looks too abrupt; 30 reads as a
 * graceful but clearly physical fall. */
export const GRAVITY = 30;

/**
 * Advance every element by one time step.
 *
 * @param {Float32Array} array  the buffer holding the positions
 * @param {number} stride       numbers per element (3 for xyz, 16 for a matrix)
 * @param {number} yOffset      index of y inside one element (1 for xyz, 13 for a matrix)
 * @param {Float32Array} velocities  vertical speed per element (kept between calls)
 * @param {number} count        how many elements are in use
 * @param {number} dt           seconds since the last step
 * @param {number} floorY       height of the floor
 * @param {object} [options]
 * @param {number} [options.gravity=GRAVITY]
 * @param {number} [options.bounce=0.35]   share of the speed kept after hitting the floor
 * @param {number} [options.restSpeed=0.6] below this speed on the floor, an element stops
 * @returns {boolean} whether anything is still moving
 */
export function stepFall(array, stride, yOffset, velocities, count, dt, floorY, options = {}) {
  const { gravity = GRAVITY, bounce = 0.35, restSpeed = 0.6 } = options;
  let moving = false;
  for (let i = 0; i < count; i++) {
    const k = i * stride + yOffset;
    let y = array[k];
    let v = velocities[i];

    // Already lying on the floor: nothing to do.
    if (y <= floorY && v === 0) {
      if (y < floorY) array[k] = floorY;
      continue;
    }

    v -= gravity * dt;
    y += v * dt;
    if (y <= floorY) {
      y = floorY;
      v = -v * bounce; // bounce back up, losing most of the speed
      if (Math.abs(v) < restSpeed) v = 0; // too slow to bounce again: rest
    }
    array[k] = y;
    velocities[i] = v;
    if (v !== 0 || y > floorY) moving = true;
  }
  return moving;
}

/** A velocity array that grows (keeping its values) when more elements need one. */
export function ensureCapacity(velocities, count) {
  if (velocities.length >= count) return velocities;
  const bigger = new Float32Array(Math.max(count, velocities.length * 2));
  bigger.set(velocities);
  return bigger;
}
