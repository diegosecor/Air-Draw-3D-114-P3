import { FilesetResolver, HandLandmarker, FaceLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import { dependencies } from '../package.json';

// The WASM runtime must be the same version as the JS package, so read it
// from package.json instead of hard-coding it in two places.
const MEDIAPIPE_VERSION = dependencies['@mediapipe/tasks-vision'];
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const MODEL_BASE = 'https://storage.googleapis.com/mediapipe-models';

/** One MediaPipe task per thing we can track. Models are only downloaded when first used. */
const TASKS = {
  hands: {
    Task: HandLandmarker,
    model: `${MODEL_BASE}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
    options: { numHands: 2 },
  },
  face: {
    Task: FaceLandmarker,
    model: `${MODEL_BASE}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
    options: { numFaces: 1 },
  },
  body: {
    Task: PoseLandmarker,
    model: `${MODEL_BASE}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`,
    options: { numPoses: 1 },
  },
};

/** Pairs of landmark indices to connect with lines when drawing each skeleton. */
export const CONNECTIONS = {
  hands: HandLandmarker.HAND_CONNECTIONS,
  face: FaceLandmarker.FACE_LANDMARKS_CONTOURS, // eyes, brows, lips and face outline
  body: PoseLandmarker.POSE_CONNECTIONS,
};

export const LANDMARK_COUNTS = { hands: 21, face: 478, body: 33 };

let filesetPromise = null;
function loadFileset() {
  filesetPromise ??= FilesetResolver.forVisionTasks(WASM_URL).catch((err) => {
    filesetPromise = null; // allow a retry later
    throw new Error('Could not download the tracking runtime. Check your internet connection.', { cause: err });
  });
  return filesetPromise;
}

async function createTask(kind, fileset, delegate) {
  const { Task, model, options } = TASKS[kind];
  return Task.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: model, delegate },
    runningMode: 'VIDEO',
    ...options,
  });
}

/**
 * Load the model for `kind` ('hands' | 'face' | 'body'). Returns an object
 * with detect(video, timeMs), which gives a list of tracked instances:
 *   [{ landmarks: [{x, y, z, visibility?}, ...], handedness? }, ...]
 */
export async function createTracker(kind) {
  const fileset = await loadFileset();

  // Try the GPU first; some machines can't run it, and the CPU is slower but works.
  // Keep each failure's reason, so the error says *why* instead of just "could not load".
  let task;
  const failures = [];
  for (const delegate of ['GPU', 'CPU']) {
    const started = performance.now();
    try {
      task = await createTask(kind, fileset, delegate);
      console.info(`[trackers] ${kind} model ready on ${delegate} in ${Math.round(performance.now() - started)} ms`);
      break;
    } catch (err) {
      const reason = err?.message || String(err);
      failures.push(`${delegate} after ${Math.round((performance.now() - started) / 1000)}s: ${reason}`);
      console.warn(`[trackers] ${kind} model failed on ${delegate}`, err);
    }
  }
  if (!task) {
    throw new Error(`Could not load the ${kind} tracking model (${failures.join(' | ')}).`);
  }

  let lastVideoTime = -1;
  let lastResult = [];

  return {
    detect(video, timeMs) {
      // Only run the model when the camera has produced a new frame.
      if (video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        lastResult = toInstances(kind, task.detectForVideo(video, timeMs));
      }
      return lastResult;
    },
  };
}

/**
 * The three tasks return differently shaped results; give them one shape.
 * Hands and body also come with `worldLandmarks`: the same points as a real
 * 3D skeleton in metres (origin at the hand centre / between the hips), which
 * is much better for depth than the image landmarks' z. The face has none.
 */
function toInstances(kind, result) {
  if (kind === 'hands') {
    return result.landmarks.map((landmarks, i) => ({
      landmarks,
      worldLandmarks: result.worldLandmarks?.[i],
      handedness: result.handedness[i],
    }));
  }
  if (kind === 'face') {
    return result.faceLandmarks.map((landmarks) => ({ landmarks }));
  }
  return result.landmarks.map((landmarks, i) => ({ landmarks, worldLandmarks: result.worldLandmarks?.[i] }));
}
