import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { RenderPixelatedPass } from 'three/addons/postprocessing/RenderPixelatedPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CONNECTIONS, LANDMARK_COUNTS } from './trackers.js';
import { resampleSegment } from './stroke.js';
import { createBrushKit, createBrushStroke, createEchoStroke } from './brushes.js';
import { createAsciiPass } from './asciiPass.js';
import { createCameraMoves } from './cameraMoves.js';
import { fovForLens, DEFAULT_LENS } from './shots.js';

export const FLOOR_Y = -5.6;
export const RING_RADIUS = 7;

/** Skeleton slots: two hands, one face, one body. */
const SLOTS = { hand0: 'hands', hand1: 'hands', face: 'face', body: 'body' };
const MAX_CURSORS = 10;
/** Fog density at the starting camera distance (see render). */
const FOG_DENSITY = 0.022;

/**
 * Owns everything Three.js: renderer, camera, the tracked skeletons, the
 * strokes and the post-processing filters. main.js only talks to the
 * functions returned here.
 */
export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  // 1 render pixel = 1 CSS pixel: keeps the pixel/ASCII filters consistent
  // across screens and keeps the bloom pass cheap on high-DPI laptops.
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(fovForLens(DEFAULT_LENS), 1, 0.1, 200);
  camera.position.set(0, 3.5, 22);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, -0.5, 0);
  controls.enableDamping = true;
  // Camera moves and lenses (cameraMoves.js); it also sets the zoom limits.
  const moves = createCameraMoves(camera, controls);
  const homeDistance = camera.position.distanceTo(controls.target);

  // Lights only affect the geometric brush; points and lines ignore them.
  scene.add(new THREE.HemisphereLight(0xc8c0ff, 0x200830, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(5, 10, 8);
  scene.add(sun);

  const dot = createDotTexture();
  const stage = createStage(dot);
  scene.add(stage);

  const skeletons = {};
  for (const [slot, kind] of Object.entries(SLOTS)) {
    skeletons[slot] = createSkeleton(kind, dot);
    scene.add(skeletons[slot].group);
  }

  // --- Strokes ---

  // Everything drawn lives in this group. With "time flow" on, the group
  // drifts every frame, so what you drew a moment ago has moved up / sideways
  // / back: time becomes a spatial dimension of the drawing.
  const strokes = new THREE.Group();
  scene.add(strokes);
  const flowVelocity = new THREE.Vector3();
  const kit = createBrushKit(dot);
  const brushes = new Set(); // every live brush stroke and echo, for stats and clearing
  let palette = null;

  /** World position -> position inside the (possibly drifting) strokes group. */
  function toLocal(point) {
    return { x: point.x - strokes.position.x, y: point.y - strokes.position.y, z: point.z - strokes.position.z };
  }

  /** Start a new stroke with the given brush ('dust' | 'filaments' | 'geometric'). */
  function startStroke(brushKind, size) {
    const brush = createBrushStroke(brushKind, kit, palette, size);
    brushes.add(brush);
    strokes.add(brush.object);
    return { brush, last: null };
  }

  /** Start stamping copies of a skeleton ('hands' | 'face' | 'body'). */
  function startEcho(kind) {
    const echo = createEchoStroke(kit, palette, CONNECTIONS[kind]);
    brushes.add(echo);
    strokes.add(echo.object);
    return echo;
  }

  function stampEcho(echo, joints) {
    if (!echo.object.parent) return; // cleared
    echo.stamp(joints.map(toLocal));
  }

  const FLOW_DIRECTIONS = { off: [0, 0, 0], up: [0, 1, 0], side: [1, 0, 0], back: [0, 0, -1] };
  function setFlow(flow, speed) {
    const [x, y, z] = FLOW_DIRECTIONS[flow] ?? FLOW_DIRECTIONS.off;
    flowVelocity.set(x, y, z).multiplyScalar(speed);
  }

  const direction = { x: 1, y: 0, z: 0 };
  function addPoint(stroke, worldPoint) {
    if (!stroke.brush.object.parent) return; // stroke was cleared
    const point = toLocal(worldPoint);
    if (!stroke.last) {
      stroke.brush.addBead(point, direction);
      stroke.last = point;
      return;
    }
    const beads = resampleSegment(stroke.last, point, stroke.brush.spacing);
    if (beads.length === 0) return;
    // Direction of travel, used by brushes that orient their pieces.
    const length = Math.hypot(point.x - stroke.last.x, point.y - stroke.last.y, point.z - stroke.last.z);
    direction.x = (point.x - stroke.last.x) / length;
    direction.y = (point.y - stroke.last.y) / length;
    direction.z = (point.z - stroke.last.z) / length;
    beads.forEach((bead) => stroke.brush.addBead(bead, direction));
    stroke.last = beads[beads.length - 1];
  }

  function clearStrokes() {
    for (const brush of brushes) brush.dispose();
    brushes.clear();
    strokes.clear();
    strokes.position.set(0, 0, 0);
  }

  function stats() {
    let elements = 0;
    for (const brush of brushes) elements += brush.size();
    return { strokes: brushes.size, elements };
  }

  // --- Post-processing ---
  //   glow:  render -> bloom
  //   pixel: pixelated render -> bloom
  //   ascii: render -> bloom -> ascii

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const pixelPass = new RenderPixelatedPass(5, scene, camera, { normalEdgeStrength: 0, depthEdgeStrength: 0 });
  // Threshold > 0 so a coloured background doesn't bloom, only the bright drawing.
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 1.0, 0.55, 0.12);
  const ascii = createAsciiPass();
  for (const pass of [renderPass, pixelPass, bloomPass, ascii.pass, new OutputPass()]) composer.addPass(pass);

  function setFilter(filter) {
    renderPass.enabled = filter !== 'pixel';
    pixelPass.enabled = filter === 'pixel';
    ascii.pass.enabled = filter === 'ascii';
    bloomPass.strength = filter === 'pixel' ? 0.7 : 1.0;
  }

  // Every pass starts enabled; begin with plain glow until main.js picks a filter.
  setFilter('glow');

  function setFilterSize(filter, size) {
    if (filter === 'pixel') pixelPass.setPixelSize(size);
    if (filter === 'ascii') ascii.setCellSize(size);
  }

  function setPalette(next) {
    palette = next;
    scene.background?.dispose?.(); // free the previous palette's gradient texture
    scene.background = createGradientTexture(next.background);
    // Fog fades what is far away into the background: a strong depth cue.
    scene.fog = new THREE.FogExp2(next.background[1], FOG_DENSITY);
    ascii.setBackground(next.background[1]);
    for (const skeleton of Object.values(skeletons)) skeleton.setAccent(next.a);
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    composer.setSize(width, height);
    ascii.setResolution(width, height);
  }
  window.addEventListener('resize', resize);
  resize();

  // Gravity: when on, everything drawn falls to the floor and stays there.
  let gravityOn = false;
  function setGravity(on) {
    gravityOn = on;
  }

  /** @param {number} [dt=0] seconds since the last frame (moves the time flow and gravity) */
  function render(dt = 0) {
    strokes.position.addScaledVector(flowVelocity, dt);
    if (gravityOn && dt > 0) {
      // The strokes group may have drifted (time flow), so find the floor in its own space.
      const floorY = FLOOR_Y - strokes.position.y;
      for (const brush of brushes) brush.fall(dt, floorY);
    }
    moves.update(dt); // camera move, or the mouse (OrbitControls)
    // A telephoto lens films from far away. With fixed fog the drawing would
    // vanish into it, so farther than the starting distance the fog thins
    // out: the drawing keeps its look and what is behind it still fades.
    if (scene.fog) {
      scene.fog.density = FOG_DENSITY * Math.min(1, homeDistance / camera.position.distanceTo(controls.target));
    }
    composer.render();
  }

  return {
    camera,
    startStroke,
    addPoint,
    startEcho,
    stampEcho,
    setFlow,
    setGravity,
    isGravityOn: () => gravityOn,
    clearStrokes,
    stats,
    /** slot: 'hand0' | 'hand1' | 'face' | 'body'; joints null hides it. */
    updateSkeleton: (slot, joints, cursors, drawing) => skeletons[slot].update(joints, cursors, drawing),
    setSkeletonVisible: (visible) => Object.values(skeletons).forEach((s) => s.setStructureVisible(visible)),
    setStageVisible: (visible) => {
      stage.visible = visible;
    },
    setGuidesVisible: (visible) => Object.values(skeletons).forEach((s) => s.setGuidesVisible(visible)),
    /** Slowly orbit the camera around the drawing, so its depth is always visible. */
    setAutoRotate: (on) => {
      controls.autoRotate = on;
      controls.autoRotateSpeed = 0.8;
    },
    playShot: moves.playShot,
    setLens: moves.setLens,
    resetCamera: moves.reset,
    stopShot: moves.stop,
    setHandheld: moves.setHandheld,
    cameraState: moves.state,
    setFilter,
    setFilterSize,
    setPalette,
    render,
  };
}

/** Soft round sprite used by every particle, drawn once on a canvas. */
function createDotTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Ring sprite for the drawing cursors. */
function createRingTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Diagonal background gradient (bottom-left -> top-right), used as scene.background. */
function createGradientTexture([from, to]) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 256, 256, 0);
  gradient.addColorStop(0, from);
  gradient.addColorStop(1, to);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * The "instrument" around the drawing: a measuring ring with tick marks on
 * the floor and a faint grid of dots, so depth is readable when you orbit.
 */
function createStage(dot) {
  const stage = new THREE.Group();
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 });

  const ringPoints = [];
  for (let i = 0; i < 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    ringPoints.push(new THREE.Vector3(Math.cos(a) * RING_RADIUS, FLOOR_Y, Math.sin(a) * RING_RADIUS));
  }
  stage.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ringPoints), lineMaterial));

  const ticks = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const inner = i % 6 === 0 ? RING_RADIUS - 0.6 : RING_RADIUS - 0.25;
    ticks.push(new THREE.Vector3(Math.cos(a) * inner, FLOOR_Y, Math.sin(a) * inner));
    ticks.push(new THREE.Vector3(Math.cos(a) * RING_RADIUS, FLOOR_Y, Math.sin(a) * RING_RADIUS));
  }
  stage.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ticks), lineMaterial));

  const grid = [];
  for (let x = -14; x <= 14; x += 1) {
    for (let z = -14; z <= 14; z += 1) grid.push(x, FLOOR_Y, z);
  }
  const gridGeometry = new THREE.BufferGeometry();
  gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(grid, 3));
  stage.add(
    new THREE.Points(
      gridGeometry,
      new THREE.PointsMaterial({ size: 0.07, map: dot, color: 0x8890b0, transparent: true, opacity: 0.35, depthWrite: false }),
    ),
  );
  return stage;
}

/**
 * A tracked hand, face or body: glowing joints, thin connecting lines, and a
 * ring cursor on every landmark that is drawing.
 */
function createSkeleton(kind, dot) {
  const count = LANDMARK_COUNTS[kind];
  const connections = CONNECTIONS[kind];

  const group = new THREE.Group();
  group.visible = false;
  const structure = new THREE.Group();
  group.add(structure);

  const jointGeometry = new THREE.BufferGeometry();
  jointGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const joints = new THREE.Points(
    jointGeometry,
    new THREE.PointsMaterial({
      size: kind === 'face' ? 0.07 : 0.26,
      map: dot,
      color: 0xdfe4ff,
      transparent: true,
      opacity: kind === 'face' ? 0.6 : 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  joints.frustumCulled = false;
  structure.add(joints);

  const boneGeometry = new THREE.BufferGeometry();
  boneGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(connections.length * 2 * 3), 3));
  const bones = new THREE.LineSegments(
    boneGeometry,
    new THREE.LineBasicMaterial({ color: 0xdfe4ff, transparent: true, opacity: 0.35 }),
  );
  bones.frustumCulled = false;
  structure.add(bones);

  const cursorMaterial = new THREE.SpriteMaterial({ map: createRingTexture(), transparent: true, depthWrite: false });
  const cursors = Array.from({ length: MAX_CURSORS }, () => {
    const sprite = new THREE.Sprite(cursorMaterial);
    sprite.scale.setScalar(0.6);
    group.add(sprite);
    return sprite;
  });
  const accent = new THREE.Color(0xff6a1f);

  // Depth guides: a vertical line from each cursor down to the floor, and a
  // dot where it lands. Seen from the front, depth is otherwise invisible;
  // the dot moving forward/back on the floor shows it.
  const guides = new THREE.Group();
  group.add(guides);
  const guideMaterial = new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.45 });
  const dropGeometry = new THREE.BufferGeometry();
  dropGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_CURSORS * 2 * 3), 3));
  const drops = new THREE.LineSegments(dropGeometry, guideMaterial);
  drops.frustumCulled = false;
  guides.add(drops);
  const footGeometry = new THREE.BufferGeometry();
  footGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_CURSORS * 3), 3));
  const footMaterial = new THREE.PointsMaterial({
    size: 0.5,
    map: dot,
    color: accent,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const feet = new THREE.Points(footGeometry, footMaterial);
  feet.frustumCulled = false;
  guides.add(feet);

  /**
   * @param {Array<{x,y,z}>|null} points  world-space landmarks, or null to hide
   * @param {Array<{x,y,z}>} [tips]  positions of the drawing landmarks (one cursor each)
   * @param {boolean} [drawing]  colours the cursors while drawing
   */
  function update(points, tips = [], drawing = false) {
    if (!points) {
      group.visible = false;
      return;
    }
    group.visible = true;

    const jointAttr = jointGeometry.getAttribute('position');
    for (let i = 0; i < count && i < points.length; i++) jointAttr.setXYZ(i, points[i].x, points[i].y, points[i].z);
    jointAttr.needsUpdate = true;

    const boneAttr = boneGeometry.getAttribute('position');
    connections.forEach(({ start, end }, i) => {
      const a = points[start];
      const b = points[end];
      if (!a || !b) return;
      boneAttr.setXYZ(i * 2, a.x, a.y, a.z);
      boneAttr.setXYZ(i * 2 + 1, b.x, b.y, b.z);
    });
    boneAttr.needsUpdate = true;

    cursors.forEach((sprite, i) => {
      sprite.visible = i < tips.length;
      if (sprite.visible) sprite.position.set(tips[i].x, tips[i].y, tips[i].z);
    });
    cursorMaterial.color.set(drawing ? accent : 0xffffff);

    const dropAttr = dropGeometry.getAttribute('position');
    const footAttr = footGeometry.getAttribute('position');
    const shown = Math.min(tips.length, MAX_CURSORS);
    for (let i = 0; i < shown; i++) {
      const { x, y, z } = tips[i];
      dropAttr.setXYZ(i * 2, x, y, z);
      dropAttr.setXYZ(i * 2 + 1, x, FLOOR_Y, z);
      footAttr.setXYZ(i, x, FLOOR_Y, z);
    }
    dropAttr.needsUpdate = true;
    footAttr.needsUpdate = true;
    dropGeometry.setDrawRange(0, shown * 2);
    footGeometry.setDrawRange(0, shown);
  }

  return {
    group,
    update,
    setStructureVisible: (visible) => {
      structure.visible = visible;
    },
    setGuidesVisible: (visible) => {
      guides.visible = visible;
    },
    setAccent: (color) => {
      accent.set(color);
      guideMaterial.color.set(color);
      footMaterial.color.set(color);
    },
  };
}
