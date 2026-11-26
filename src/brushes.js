import * as THREE from 'three';
import { paletteMix } from './palettes.js';
import { createGrowableGeometry } from './growable.js';
import { stepFall, ensureCapacity } from './gravity.js';

/** Every point / line brush stores a position and a colour per vertex. */
const LAYOUT = { position: 3, color: 3 };

/**
 * Brushes turn the path of a fingertip into 3D geometry. The path arrives as
 * evenly spaced "beads" (see stroke.js); every brush implements:
 *   object         the Three.js object to add to the scene
 *   spacing        distance between beads it wants
 *   addBead(p, d)  extend the stroke at point p, moving in direction d
 *   fall(dt, y)    one step of gravity: elements drop toward the floor at height y
 *   size()         how many elements it has drawn (for the stats)
 *   dispose()      free its GPU memory
 *
 *   dust       glowing particles scattered around the path (point cloud)
 *   filaments  a bundle of thin hair-like lines that wander around the path
 *   geometric  small plates and bars tumbling along the path
 */

const UP = new THREE.Vector3(0, 1, 0);

/** Roughly normal random number (mean 0, sd ~1), so elements cluster near the path. */
function gaussian() {
  return (Math.random() + Math.random() + Math.random() - 1.5) * 2;
}

/** Shared materials and geometries, created once and reused by every stroke. */
export function createBrushKit(dotTexture) {
  return {
    dust: new THREE.PointsMaterial({
      size: 0.11,
      map: dotTexture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    // Fairly transparent: overlapping strands build up colour, and they stay
    // below the bloom threshold instead of melting into one glowing tube.
    filament: new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false }),
    piece: new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.25 }),
    plate: new THREE.BoxGeometry(1, 1, 1),
    bar: new THREE.CylinderGeometry(1, 1, 1, 6),
  };
}

/**
 * @param {'dust'|'filaments'|'geometric'} kind
 * @param {object} kit       from createBrushKit
 * @param {object} palette   from palettes.js
 * @param {number} scale     brush size multiplier from the menu
 */
export function createBrushStroke(kind, kit, palette, scale) {
  const a = new THREE.Color(palette.a);
  const b = new THREE.Color(palette.b);
  const colorFor = (y, random, out) => out.copy(a).lerp(b, paletteMix(palette.mode, y, random));

  if (kind === 'filaments') return createFilaments(kit, colorFor, scale);
  if (kind === 'geometric') return createGeometric(kit, colorFor, scale);
  return createDust(kit, colorFor, scale);
}

/**
 * Echo: instead of following one point, stamps a copy of the whole skeleton
 * (its connecting lines) every so often, like a chronophotograph. Combined
 * with the time flow, the copies spread out into a sculpture of the motion.
 * All stamps of one echo share a single geometry, so it stays one draw call.
 */
export function createEchoStroke(kit, palette, connections) {
  const MAX_STAMPS = 400;
  const maxVertices = connections.length * 2 * MAX_STAMPS;
  const a = new THREE.Color(palette.a);
  const b = new THREE.Color(palette.b);

  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), kit.filament);
  lines.frustumCulled = false;
  const buffer = createGrowableGeometry(lines, LAYOUT, { initial: connections.length * 2 * 8, max: maxVertices });

  let vertexCount = 0;
  let stamps = 0;
  const color = new THREE.Color();
  const faller = createFaller();

  return {
    object: lines,
    fall(dt, floorY) {
      const positions = buffer.attribute('position');
      if (faller.step(positions.array, 3, 1, vertexCount, dt, floorY)) positions.needsUpdate = true;
    },
    /** Add one copy of the skeleton. `points` are already in the stroke group's space. */
    stamp(points) {
      faller.wake();
      if (!buffer.reserve(vertexCount + connections.length * 2)) return;
      const positions = buffer.attribute('position');
      const colors = buffer.attribute('color');
      // Each stamp gets one shade, so consecutive copies read as separate moments.
      const tone = (stamps * 0.07) % 1;
      for (const { start, end } of connections) {
        const p = points[start];
        const q = points[end];
        if (!p || !q) continue;
        color.copy(a).lerp(b, paletteMix(palette.mode, (p.y + q.y) / 2, tone));
        positions.setXYZ(vertexCount, p.x, p.y, p.z);
        colors.setXYZ(vertexCount, color.r, color.g, color.b);
        positions.setXYZ(vertexCount + 1, q.x, q.y, q.z);
        colors.setXYZ(vertexCount + 1, color.r, color.g, color.b);
        vertexCount += 2;
      }
      stamps += 1;
      buffer.setUsed(vertexCount);
    },
    size: () => vertexCount / 2,
    dispose: () => buffer.dispose(),
  };
}

/**
 * Gravity state for one stroke: a vertical speed per element, plus a flag so
 * a stroke whose elements all rest on the floor costs nothing per frame
 * (until new elements are drawn into it or the floor moves).
 */
function createFaller() {
  // Each element gets a small random push (up or down) when gravity first
  // takes it, so a drawing crumbles as it falls instead of dropping as one block.
  const KICK = 1.5; // world units per second
  let velocities = new Float32Array(0);
  let kicked = 0; // elements that already got their push
  let restingOn = null; // floor height everything was resting on, or null

  return {
    /** New elements were added: they may be in the air. */
    wake() {
      restingOn = null;
    },
    /** One gravity step over `count` elements of `array`. Returns whether the array changed. */
    step(array, stride, yOffset, count, dt, floorY) {
      if (restingOn === floorY || count === 0) return false;
      velocities = ensureCapacity(velocities, count);
      for (; kicked < count; kicked++) velocities[kicked] = (Math.random() * 2 - 1) * KICK;
      const moving = stepFall(array, stride, yOffset, velocities, count, dt, floorY);
      restingOn = moving ? null : floorY;
      return true;
    },
  };
}

function createDust(kit, colorFor, scale) {
  const MAX = 30000;
  const PER_BEAD = 4;
  const radius = 0.11 * scale;

  const points = new THREE.Points(new THREE.BufferGeometry(), kit.dust);
  // The bounding sphere would be computed while the stroke is still empty,
  // so frustum culling could wrongly hide it.
  points.frustumCulled = false;
  const buffer = createGrowableGeometry(points, LAYOUT, { initial: 512, max: MAX });

  let count = 0;
  const color = new THREE.Color();
  const faller = createFaller();

  return {
    object: points,
    spacing: 0.08,
    addBead(p) {
      if (!buffer.reserve(count + PER_BEAD)) return;
      const positions = buffer.attribute('position');
      const colors = buffer.attribute('color');
      for (let k = 0; k < PER_BEAD; k++) {
        positions.setXYZ(count, p.x + gaussian() * radius, p.y + gaussian() * radius, p.z + gaussian() * radius);
        colorFor(p.y, Math.random(), color).multiplyScalar(0.55 + Math.random() * 0.45);
        colors.setXYZ(count, color.r, color.g, color.b);
        count += 1;
      }
      buffer.setUsed(count);
      faller.wake();
    },
    fall(dt, floorY) {
      const positions = buffer.attribute('position');
      if (faller.step(positions.array, 3, 1, count, dt, floorY)) positions.needsUpdate = true;
    },
    size: () => count,
    dispose: () => buffer.dispose(),
  };
}

function createFilaments(kit, colorFor, scale) {
  const STRANDS = 18;
  const MAX_STEPS = 1500;
  const radius = 0.24 * scale;
  const maxVertices = STRANDS * MAX_STEPS * 2; // each step adds one segment (2 vertices) per strand

  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), kit.filament);
  lines.frustumCulled = false;
  const buffer = createGrowableGeometry(lines, LAYOUT, { initial: STRANDS * 2 * 64, max: maxVertices });

  // Each strand keeps an offset from the path that wanders a little at every
  // step (a random walk), so the strands cross and tangle like hair.
  const strands = Array.from({ length: STRANDS }, () => ({
    offset: new THREE.Vector3(gaussian(), gaussian(), gaussian()).multiplyScalar(radius * 0.6),
    previous: null,
    tone: Math.random(), // each strand keeps its own shade
  }));

  let vertexCount = 0;
  const color = new THREE.Color();
  const position = new THREE.Vector3();
  const faller = createFaller();

  return {
    object: lines,
    spacing: 0.08,
    fall(dt, floorY) {
      const positions = buffer.attribute('position');
      if (faller.step(positions.array, 3, 1, vertexCount, dt, floorY)) positions.needsUpdate = true;
    },
    addBead(p) {
      faller.wake();
      if (!buffer.reserve(vertexCount + STRANDS * 2)) return;
      const positions = buffer.attribute('position');
      const colors = buffer.attribute('color');
      for (const strand of strands) {
        strand.offset.x += gaussian() * radius * 0.12;
        strand.offset.y += gaussian() * radius * 0.12;
        strand.offset.z += gaussian() * radius * 0.12;
        strand.offset.clampLength(0, radius * 1.6);
        position.set(p.x, p.y, p.z).add(strand.offset);

        if (strand.previous) {
          colorFor(p.y, strand.tone, color).multiplyScalar(0.8);
          positions.setXYZ(vertexCount, strand.previous.x, strand.previous.y, strand.previous.z);
          colors.setXYZ(vertexCount, color.r, color.g, color.b);
          positions.setXYZ(vertexCount + 1, position.x, position.y, position.z);
          colors.setXYZ(vertexCount + 1, color.r, color.g, color.b);
          vertexCount += 2;
        } else {
          strand.previous = new THREE.Vector3();
        }
        strand.previous.copy(position);
      }
      buffer.setUsed(vertexCount);
    },
    size: () => vertexCount / 2,
    dispose: () => buffer.dispose(),
  };
}

function createGeometric(kit, colorFor, scale) {
  // InstancedMesh reserves all its instances up front, so keep this modest:
  // 2000 pieces is a stroke of about 240 world units.
  const MAX = 2000;
  const scatter = 0.2 * scale;

  const group = new THREE.Group();
  const plates = new THREE.InstancedMesh(kit.plate, kit.piece, MAX);
  const bars = new THREE.InstancedMesh(kit.bar, kit.piece, MAX);
  for (const mesh of [plates, bars]) {
    mesh.count = 0;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const spin = new THREE.Quaternion();
  const size = new THREE.Vector3();
  const color = new THREE.Color();
  const white = new THREE.Color(0xffffff);
  const fallers = new Map([
    [plates, createFaller()],
    [bars, createFaller()],
  ]);

  function place(mesh) {
    fallers.get(mesh).wake();
    if (mesh.count >= MAX) return;
    color.multiplyScalar(0.6 + Math.random() * 0.4);
    if (Math.random() < 0.05) color.lerp(white, 0.7); // a few pale pieces catch the eye
    matrix.compose(position, rotation, size);
    mesh.setMatrixAt(mesh.count, matrix);
    mesh.setColorAt(mesh.count, color);
    mesh.count += 1;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }

  return {
    object: group,
    spacing: 0.12,
    addBead(p, dir) {
      position.set(p.x + gaussian() * scatter, p.y + gaussian() * scatter, p.z + gaussian() * scatter);
      // Pieces roughly follow the stroke, with some tumble.
      direction.set(dir.x + gaussian() * 0.35, dir.y + gaussian() * 0.35, dir.z + gaussian() * 0.35).normalize();
      rotation.setFromUnitVectors(UP, direction);
      spin.setFromAxisAngle(UP, Math.random() * Math.PI * 2);
      rotation.multiply(spin);
      colorFor(p.y, Math.random(), color);

      if (Math.random() < 0.55) {
        const s = scale * (0.6 + Math.random() * 0.8);
        size.set(0.28 * s, 0.2 * s, 0.035 * s);
        place(plates);
      } else {
        const length = scale * (0.25 + Math.random() * 0.6);
        size.set(0.022 * scale, length, 0.022 * scale);
        place(bars);
      }
    },
    fall(dt, floorY) {
      // Each piece's matrix stores its position; y is element 13 of the 16.
      for (const [mesh, faller] of fallers) {
        if (faller.step(mesh.instanceMatrix.array, 16, 13, mesh.count, dt, floorY)) {
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
    },
    size: () => plates.count + bars.count,
    dispose: () => {
      plates.dispose();
      bars.dispose();
    },
  };
}
