/**
 * The <video> element can be fed either by the webcam or by a video file the
 * user loads. Both functions throw an Error with a user-friendly message if
 * anything goes wrong.
 */

/** Stop whatever is playing in the video element (webcam stream or file). */
function stopInput(video) {
  const stream = video.srcObject;
  if (stream) stream.getTracks().forEach((track) => track.stop());
  video.srcObject = null;
  if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
  video.removeAttribute('src');
  video.load();
}

/** Ask for the webcam and attach it to the video element. */
export async function startCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This browser does not support camera access. Try a recent Chrome, Edge or Firefox.');
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: false,
    });
  } catch (err) {
    if (err.name === 'NotAllowedError') {
      throw new Error('Camera permission was denied. Allow camera access in the address bar and try again.');
    }
    if (err.name === 'NotFoundError') {
      throw new Error('No camera was found on this device.');
    }
    if (err.name === 'NotReadableError') {
      throw new Error('The camera is already in use by another app.');
    }
    throw new Error(`Could not start the camera (${err.name}).`);
  }

  stopInput(video);
  video.loop = false;
  video.srcObject = stream;
  await video.play();
  return stream;
}

/**
 * Play a video file from the user's computer in the video element, looping.
 * The file never leaves the browser: it is read through a local blob: URL.
 */
export async function startVideoFile(video, file) {
  if (!file) throw new Error('No video file was selected.');
  if (file.type && !file.type.startsWith('video/')) {
    throw new Error(`"${file.name}" is not a video file.`);
  }

  stopInput(video);
  video.loop = true;
  video.src = URL.createObjectURL(file);

  // Wait until the browser knows the size and length of the video.
  await new Promise((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error(`This browser can't play "${file.name}". Try an MP4 (H.264) or WebM file.`));
  });
  video.onloadedmetadata = null;
  video.onerror = null;
  await resolveDuration(video);
  try {
    await video.play();
  } catch (err) {
    // Chrome refuses to play a silent video while the tab is in the background
    // ("paused to save power"). The video is loaded fine: start it as soon as
    // the tab is visible again instead of reporting an error.
    if (!document.hidden) throw err;
    document.addEventListener('visibilitychange', () => video.play().catch(() => {}), { once: true });
  }
}

/**
 * WebM files recorded in a browser often don't store their length, so
 * `video.duration` is Infinity. Seeking far past the end makes the browser
 * scan the file and find the real duration; then we rewind. Gives up after
 * a few seconds and leaves the duration unknown (the timeline handles that).
 */
async function resolveDuration(video) {
  if (Number.isFinite(video.duration)) return;
  await new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener('durationchange', onChange);
      resolve();
    };
    const onChange = () => {
      if (Number.isFinite(video.duration)) done();
    };
    const timer = setTimeout(done, 3000);
    video.addEventListener('durationchange', onChange);
    video.currentTime = 1e101;
  });
  video.currentTime = 0;
}
