# Air Draw 3D

### ▶ [Open the app](https://diegosecor.github.io/Air-Draw-3D-114-P3/)

**https://diegosecor.github.io/Air-Draw-3D-114-P3/** · works best in Chrome or Edge on a computer with a webcam. Allow camera access when asked, or press *Use a video file*.

Portfolio page: [diegosecor.github.io/list-project/coding-air-draw.html](https://diegosecor.github.io/list-project/coding-air-draw.html)

![Live drawing: time flow pushes each new gesture back through depth](https://diegosecor.github.io/Images/coding-with-ai/air-draw/gifs/01_dibujo_en_vivo_tiempo.gif)

---

## What it does

Air Draw 3D is an interactive Three.js and MediaPipe app that turns physical movement into 3D drawings. You can use a live webcam or pre-recorded videos to paint editable 3D shapes in space with your hands, face, or full body.

## How to use it

1. **Select input:** Turn on your webcam or pick one of the athlete sample videos.
2. **Choose tracking:** Select what draws (hands, face, or body), plus your brush style and colors.
3. **Start drawing:** Toggle the draw button on to paint in 3D, and move the camera to explore your sculpture.

## Features I'm most proud of

- **Live and video input:** Works smoothly with both a real-time camera and fast sports videos.
- **Flexible tracking:** Easily switch between hands, face, and full-body pose tracking.
- **Interactive 3D space:** Adjust depth, gravity, time speed, and camera angles on your strokes in real time.

## How to run it locally

This is a client-side web app, so you just need a local server and browser camera permissions. Use the commands below to run it.

## Secrets

This app runs 100% in the browser and does not use any API keys or secrets. Details are listed below.

## How I used AI

I used AI to help write the Three.js rendering logic, connect MediaPipe tracking to 3D space, and debug the UI in `src/`, `tests/`, `index.html`, `src/style.css` and `vite.config.js` (see [Who wrote the code](#who-wrote-the-code)). I designed the creative concept, styled the brushes and visual presets, set up the athlete test videos, and tested the app.

---

## Gallery

| | |
|---|---|
| ![Skeleton echo: repeated body positions form a motion trail](https://diegosecor.github.io/Images/coding-with-ai/air-draw/gifs/05_eco_del_esqueleto.gif) | ![Gravity: strokes fall and accumulate on the ground plane](https://diegosecor.github.io/Images/coding-with-ai/air-draw/gifs/02_gravedad.gif) |
| **Skeleton echo** · repeated body positions form a motion trail | **Gravity** · strokes fall and accumulate on the ground plane |
| ![Vertigo: a cinematic lens move through the drawing](https://diegosecor.github.io/Images/coding-with-ai/air-draw/gifs/03_movimiento_vertigo.gif) | ![Glow, pixel and ASCII filters](https://diegosecor.github.io/Images/coding-with-ai/air-draw/gifs/04_filtros_glow_pixel_ascii.gif) |
| **Vertigo** · a cinematic lens move through the drawing | **Filters** · glow, pixel and ASCII |
| ![Simone Biles movement rendered with Aurora filaments](https://diegosecor.github.io/Images/coding-with-ai/air-draw/02_biles_filamentos_aurora.png) | ![Novak Djokovic movement rendered with an Ember geometric brush](https://diegosecor.github.io/Images/coding-with-ai/air-draw/04_djokovic_geometrico_ember.png) |
| **Biles** · filament brush · Aurora palette | **Djokovic** · geometric brush · Ember palette |
| ![Ronaldinho movement transformed into a spatial drawing with a 16 mm lens](https://diegosecor.github.io/Images/coding-with-ai/air-draw/00_portada_ronaldinho_lente_16mm.png) | ![Full-body skeleton tracking and depth calibration](https://diegosecor.github.io/Images/coding-with-ai/air-draw/09_seguimiento_esqueleto_y_profundidad.png) |
| **Ronaldinho** · 16 mm lens · spatial movement field | **Tracking** · full-body skeleton and depth |
| ![Pixel filter applied to the tracked figure](https://diegosecor.github.io/Images/coding-with-ai/air-draw/06_filtro_pixel.png) | ![ASCII filter applied to the tracked figure](https://diegosecor.github.io/Images/coding-with-ai/air-draw/07_filtro_ascii.png) |
| **Pixel filter** | **ASCII filter** |

![Complete Air Draw 3D interface: tracking, brush, depth, color, filters and camera controls](https://diegosecor.github.io/Images/coding-with-ai/air-draw/10_interfaz_completa.png)

**Complete interface** · tracking, brush, depth, color, filters and camera controls

---

## AI-generated documentation

> **Everything below this line was written by Claude Code (AI, model Claude Opus 5.5) at my request.** It is reference material; the sections above it are mine.

### Run it locally

Requires [Node.js](https://nodejs.org/) 20 or newer and a browser with WebGL 2 (Chrome or Edge recommended).

```bash
npm install      # install dependencies
npm run dev      # start the app at http://localhost:5173
npm test         # run the test suite (Vitest)
npm run build    # production build into dist/
npm run preview  # serve the production build locally
```

The camera only works on `https://` pages or on `localhost`, so open the address that `npm run dev` prints (not the `index.html` file directly).

### Secrets and privacy

- **No API keys, passwords or private credentials** are used anywhere, so there is nothing to hide in the repository or the deployed site.
- The MediaPipe runtime and models are public files downloaded at run time from jsDelivr and Google's model storage, only when a tracker is first switched on.
- **The camera image and any video you load never leave the browser:** a loaded video is read through a local `blob:` URL and is never uploaded.
- Menu settings are saved only in the browser's `localStorage`.

### Controls

| Input | Action |
|---|---|
| `Space` | Drawing on / off |
| `G` | Gravity on / off |
| `C` | Clear the drawing |
| `[` `]` | Pixel / ASCII filter size |
| `M` | Show / hide the menu |
| `1` – `8` | Camera moves: Orbit 360, Push in, Reveal, Crane up, Flyby, Spiral, Vertigo, Crash zoom |
| `Esc` | Stop a camera move |
| Pinch (thumb + index) | That hand draws while the fingers touch, even with drawing off |
| Drag / scroll | Orbit / zoom the 3D view |

When a video is loaded, a timeline at the bottom gives play/pause, scrubbing, playback speed and a motion chart (how fast the tracked point moves along the video).

### How it works

1. **Input** — the webcam or a video file feeds a `<video>` element (`camera.js`).
2. **Tracking** — MediaPipe Tasks Vision finds hand, face or full-body landmarks in each new frame (`trackers.js`, `sources.js`).
3. **3D mapping** — landmarks are converted to scene coordinates; depth is estimated from how big the hand, face or body looks in the image, learning each person's range automatically (`mapping.js`, `depth.js`).
4. **Smoothing** — a One Euro filter removes jitter without adding lag (`smoothing.js`).
5. **Drawing** — one pen per drawing landmark turns its path into evenly spaced points and feeds a brush: Dust, Filaments or Geometric (`pens.js`, `stroke.js`, `brushes.js`).
6. **Rendering** — Three.js draws the scene with bloom and optional pixel or ASCII filters; time flow, gravity and camera moves animate it every frame (`scene.js`, `gravity.js`, `shots.js`, `cameraMoves.js`).

### Project structure

| File | Responsibility |
|---|---|
| `src/main.js` | Wires everything together: frame loop, keyboard, menu callbacks, input and tracking |
| `src/camera.js` | Starts the webcam or plays a local video file, with clear error messages |
| `src/trackers.js` | Loads the MediaPipe hand, face and pose models on first use |
| `src/sources.js` | What can be tracked, which landmarks can draw, and a visibility gate for unreliable points |
| `src/mapping.js` | Converts MediaPipe landmarks into Three.js world coordinates |
| `src/depth.js` | Monocular depth estimate from apparent size, with automatic or manual calibration |
| `src/smoothing.js` | One Euro filter (plus a short median) for tracked points |
| `src/pens.js` | One pen per drawing landmark: starts, feeds and ends strokes |
| `src/stroke.js` | Resamples a path into evenly spaced beads |
| `src/brushes.js` | Dust, Filaments and Geometric brushes, and the skeleton echo |
| `src/growable.js` | Growth rule for the GPU buffers as a stroke gets longer |
| `src/gravity.js` | Falling, bouncing and resting of every drawn element |
| `src/scene.js` | Three.js renderer, stage, skeletons, strokes, time flow and post-processing |
| `src/asciiPass.js` | ASCII post-processing filter |
| `src/palettes.js` | Colour palettes |
| `src/shots.js` | Camera moves and lenses as plain, testable math |
| `src/cameraMoves.js` | Plays those moves on the Three.js camera |
| `src/menu.js`, `src/settings.js` | Settings panel, and saving/validating settings in `localStorage` |
| `src/hud.js` | Labels, leader lines and the near/far depth gauge drawn over the scene |
| `src/timeline.js`, `src/motion.js` | Video timeline and motion chart |
| `src/gestures.js` | Pinch gesture: fingertip gap divided by hand size, so it works near or far |
| `src/devLog.js` | Development only: mirrors app state to the dev-server terminal |

### Tests and CI

- 135 unit tests (Vitest) in `tests/` cover the core logic: depth estimation, smoothing, landmark mapping, strokes and pens, buffer growth, gravity, palettes, settings parsing, draw sources, the motion timeline, the camera moves and the pinch gesture.
- `.github/workflows/test.yml` runs the tests and a production build on every push.
- `.github/workflows/deploy.yml` builds the app and publishes it to GitHub Pages on every push to `main`.

### Tech stack

[Three.js](https://threejs.org/) 0.187 (WebGL, post-processing) · [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) 1.2.3 (hand, face and pose landmarkers) · [Vite](https://vite.dev/) 8 · [Vitest](https://vitest.dev/) 5 · GitHub Actions · GitHub Pages

### Who wrote the code

Taken from [prompt_log.md](prompt_log.md), where every prompt is recorded:

- **Claude Code (AI)** wrote nearly all of `src/`, `tests/`, `index.html`, `src/style.css`, `vite.config.js` and both workflows.
- `src/depth.js`, `src/smoothing.js`, `src/shots.js` and `src/cameraMoves.js` say in their header comment that they were written by AI at my request.
- `src/gestures.js` (`isPinching`) was first reserved for me; I later asked the AI to write it (prompt #88 in the log), and its header says so. Its threshold, `PINCH_THRESHOLD`, is left for me to calibrate with my own hand.

The test videos used during development (sports clips from YouTube) are not included in this repository.
