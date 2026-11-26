import * as THREE from 'three';

/**
 * How big a buffer should become to fit `needed` items: double the current
 * size until it fits (so a long stroke resizes only a few times), but never
 * above `max`.
 */
export function nextCapacity(current, needed, max) {
  if (needed <= current) return current;
  let capacity = Math.max(1, current);
  while (capacity < needed) capacity *= 2;
  return Math.min(capacity, max);
}

/**
 * Geometry for a stroke that starts small and grows as the stroke gets
 * longer, instead of reserving memory for the longest possible stroke up
 * front (which, with many short strokes, used hundreds of MB).
 *
 * Three.js buffers can't be resized in place, so growing builds a bigger
 * geometry, copies the old data in, swaps it into the object and frees the old one.
 *
 * @param {THREE.Points|THREE.LineSegments} object  the object drawing this geometry
 * @param {Record<string, number>} layout  attribute name -> numbers per item, e.g. { position: 3, color: 3 }
 * @param {{initial?: number, max: number}} sizes  item counts
 */
export function createGrowableGeometry(object, layout, { initial = 256, max }) {
  let capacity = 0;
  let used = 0;

  function allocate(newCapacity) {
    const old = object.geometry;
    const geometry = new THREE.BufferGeometry();
    for (const [name, itemSize] of Object.entries(layout)) {
      const array = new Float32Array(newCapacity * itemSize);
      const previous = old?.getAttribute(name);
      if (previous) array.set(previous.array.subarray(0, used * itemSize));
      geometry.setAttribute(name, new THREE.BufferAttribute(array, itemSize));
    }
    geometry.setDrawRange(0, used);
    object.geometry = geometry;
    old?.dispose();
    capacity = newCapacity;
  }

  allocate(Math.min(initial, max));

  return {
    /** Make room for `count` items in total. Returns false if that would pass the maximum. */
    reserve(count) {
      if (count <= capacity) return true;
      if (count > max) return false;
      allocate(nextCapacity(capacity, count, max));
      return true;
    },
    /** Read after reserve(): growing replaces the attributes. */
    attribute: (name) => object.geometry.getAttribute(name),
    /** How many items are filled in; also uploads the changes to the GPU. */
    setUsed(count) {
      used = count;
      object.geometry.setDrawRange(0, count);
      for (const name of Object.keys(layout)) object.geometry.getAttribute(name).needsUpdate = true;
    },
    dispose: () => object.geometry.dispose(),
  };
}
