/**
 * CAMERA MOVES AND LENSES, as plain math (no Three.js, so it can be tested).
 * Written by Claude Code (AI) at the author's request; see prompt_log.md.
 *
 * The camera always looks at a target point and sits on a sphere around it.
 * A "pose" says where on that sphere, and through which lens:
 *   az        azimuth in degrees: turning around the drawing
 *   el        elevation in degrees: 0 = level with the target, 90 = straight above
 *   distance  from the camera to the target
 *   lens      focal length in mm (16 = wide ... 200 = telephoto)
 *   target    the point looked at, {x, y, z}
 *
 * Lenses work like on a real camera with a full-frame sensor (24 mm tall):
 * a longer lens sees a narrower slice of the world. Two ways to use one:
 *   - "lens": change the lens AND move the camera so the drawing stays the
 *     same size on screen. Only the perspective changes: a wide lens up
 *     close stretches depth, a telephoto from far away flattens it.
 *   - "zoom": change the focal length without moving the camera, so the
 *     drawing gets bigger or smaller on screen (a crash zoom).
 *
 * A move ("shot") is a list of keyframes. Each keyframe says, at time t
 * (seconds from the start of the move), what some of these should be:
 *   az    degrees to have turned since the move started
 *   el    elevation in degrees
 *   size  how much of the scene fits on screen, relative to the start
 *         (0.5 = twice as close, 2 = twice as far)
 *   lens  focal length in mm, keeping the framing
 *   zoom  extra zoom factor, without moving the camera (1 = none)
 *   ease  how this segment speeds up and slows down (see EASES)
 * Anything a keyframe leaves out stays as it was; the value 'start' means
 * "back to how it was when the move started". Between keyframes the values
 * are interpolated, so every move begins exactly where the camera already is.
 */

export const SENSOR_HEIGHT = 24; // mm
export const DEFAULT_LENS = 35;
export const START = 'start';

export const LENSES = [
  { mm: 16, name: 'Wide' },
  { mm: 35, name: 'Normal' },
  { mm: 85, name: 'Portrait' },
  { mm: 200, name: 'Tele' },
];

/** Closest / farthest the user may zoom with the normal lens; scaled for other lenses. */
const ZOOM_RANGE = { min: 8, max: 45 };
/** Never farther: the camera sees 200 units, and the floor reaches 14 beyond the target. */
export const MAX_DISTANCE = 180;

/** Lowest and highest elevation a move may reach (90 would make "up" undefined). */
const EL_MIN = -10;
const EL_MAX = 88;

const DEG = Math.PI / 180;

/** Vertical field of view (degrees) of a lens on the 24 mm tall sensor. */
export function fovForLens(mm) {
  return (2 * Math.atan(SENSOR_HEIGHT / 2 / mm)) / DEG;
}

/** Half the height of the world seen at `distance` through a lens (the framing). */
export function framingAt(distance, mm) {
  return (distance * (SENSOR_HEIGHT / 2)) / mm;
}

/** How far the camera must be to see `halfHeight` above and below the target. */
export function distanceForFraming(halfHeight, mm) {
  return (halfHeight * mm) / (SENSOR_HEIGHT / 2);
}

/**
 * Zoom limits for the mouse wheel with a lens. A longer lens needs the camera
 * farther away to show the same thing, so the limits grow with it. The
 * current distance is always allowed, so switching never makes the view jump.
 */
export function distanceLimits(mm, currentDistance) {
  const scale = mm / DEFAULT_LENS;
  return {
    min: Math.min(ZOOM_RANGE.min * scale, currentDistance),
    max: Math.max(Math.min(ZOOM_RANGE.max * scale, MAX_DISTANCE), currentDistance),
  };
}

export const EASES = {
  /** Starts and stops gently, like a camera operator would. */
  smooth: (p) => p * p * (3 - 2 * p),
  /** Very fast at first, then settles: for snap moves like a crash zoom. */
  snap: (p) => 1 - (1 - p) ** 3,
};

/** The ready-made moves, in menu order (keys 1-8 play them). */
export const SHOTS = {
  orbit: {
    name: 'Orbit 360',
    keys: [{ t: 12, az: 360 }],
  },
  push: {
    name: 'Push in',
    keys: [{ t: 6, size: 0.45 }],
  },
  reveal: {
    name: 'Reveal',
    // Get close and low, then pull back and up to show the whole drawing.
    keys: [
      { t: 1.5, az: -25, el: 3, size: 0.3 },
      { t: 8, az: 20, el: 22, size: 1.4 },
    ],
  },
  crane: {
    name: 'Crane up',
    // Down to the floor, then rise until looking down from above.
    keys: [
      { t: 1.5, el: 0, size: 0.8 },
      { t: 8, el: 75, size: 1.3 },
    ],
  },
  flyby: {
    name: 'Flyby',
    // Sweep close past the drawing from one side to the other, then back.
    keys: [
      { t: 1.2, az: -70, el: 4, size: 0.4 },
      { t: 6.2, az: 70, el: 12 },
      { t: 7.8, az: START, el: START, size: START },
    ],
  },
  spiral: {
    name: 'Spiral',
    // One and a half turns while rising and closing in.
    keys: [
      { t: 10, az: 540, el: 60, size: 0.5 },
      { t: 12, el: START, size: START },
    ],
  },
  vertigo: {
    name: 'Vertigo',
    // Dolly zoom: the lens goes from tele to wide while the camera rushes in,
    // so the drawing keeps its size but the space around it stretches.
    keys: [
      { t: 1.2, lens: 85 },
      { t: 5.7, lens: 16 },
      { t: 7.2, lens: START },
    ],
  },
  crash: {
    name: 'Crash zoom',
    keys: [
      { t: 0.35, zoom: 4, ease: 'snap' },
      { t: 1.8 }, // hold
      { t: 2.6, zoom: 1 },
    ],
  },
};

export const SHOT_KEYS = Object.keys(SHOTS);

const lerp = (a, b, p) => a + (b - a) * p;
/** Interpolation for sizes and lenses: equal steps of time = equal ratios, so a zoom feels even. */
const geo = (a, b, p) => (p <= 0 ? a : p >= 1 ? b : a * (b / a) ** p);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Turn keyframes into a move that starts from the pose `start`.
 * @returns {{ duration: number, poseAt: (t: number) => object }}
 *   poseAt(t) gives { az, el, distance, lens, zoom, focal, fov, target };
 *   focal = lens * zoom is what the camera actually uses.
 */
export function createMove(keys, start) {
  const first = { t: 0, az: start.az, el: start.el, size: 1, lens: start.lens, zoom: 1, target: start.target };
  const frames = [first];
  for (const key of keys) {
    const previous = frames[frames.length - 1];
    const pick = (name, fromStart) => {
      if (key[name] === undefined) return previous[name];
      return key[name] === START ? fromStart : key[name];
    };
    frames.push({
      t: key.t,
      az: key.az === undefined ? previous.az : start.az + (key.az === START ? 0 : key.az),
      el: pick('el', start.el),
      size: pick('size', 1),
      lens: pick('lens', start.lens),
      zoom: pick('zoom', 1),
      target: key.target ?? previous.target,
      ease: EASES[key.ease ?? 'smooth'],
    });
  }

  // How much of the scene was on screen when the move started.
  const framing = framingAt(start.distance, start.lens);
  const duration = frames[frames.length - 1].t;

  function poseAt(time) {
    const t = clamp(time, 0, duration);
    let i = 1;
    while (i < frames.length - 1 && frames[i].t < t) i++;
    const a = frames[i - 1] ?? first;
    const b = frames[i] ?? first;
    const span = b.t - a.t;
    const p = span > 0 ? b.ease((t - a.t) / span) : 1;

    const lens = geo(a.lens, b.lens, p);
    const zoom = geo(a.zoom, b.zoom, p);
    // Distance comes from the framing and the lens only: zooming never moves the camera.
    const distance = distanceForFraming(framing * geo(a.size, b.size, p), lens);
    const focal = lens * zoom;
    return {
      az: lerp(a.az, b.az, p),
      el: clamp(lerp(a.el, b.el, p), EL_MIN, EL_MAX),
      distance,
      lens,
      zoom,
      focal,
      fov: fovForLens(focal),
      target: {
        x: lerp(a.target.x, b.target.x, p),
        y: lerp(a.target.y, b.target.y, p),
        z: lerp(a.target.z, b.target.z, p),
      },
    };
  }

  return { duration, poseAt };
}

/** Keyframes for switching to another lens while keeping the drawing the same size. */
export function lensKeys(mm, seconds = 1) {
  return [{ t: seconds, lens: mm }];
}

/** Keyframes that bring the camera from `start` back to `home`, turning the short way round. */
export function homeKeys(start, home, seconds = 1.5) {
  const turn = ((((home.az - start.az) % 360) + 540) % 360) - 180; // -180..180
  return [
    {
      t: seconds,
      az: turn,
      el: home.el,
      size: framingAt(home.distance, home.lens) / framingAt(start.distance, start.lens),
      lens: home.lens,
      target: home.target,
    },
  ];
}

/**
 * Handheld camera shake at time t (seconds): small rotations in degrees.
 * Sums of slow sine waves with unrelated frequencies, so it never visibly
 * repeats but stays smooth, like breathing behind a camera.
 */
export function handheldShake(t) {
  return {
    yaw: 0.22 * Math.sin(t * 1.3) + 0.1 * Math.sin(t * 3.1 + 1),
    pitch: 0.18 * Math.sin(t * 1.7 + 2) + 0.08 * Math.sin(t * 3.7 + 0.5),
    roll: 0.25 * Math.sin(t * 0.9 + 0.5) + 0.06 * Math.sin(t * 2.3 + 4),
  };
}
