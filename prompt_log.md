# Prompt log: Air Draw 3D

> **How this file was made.** I wrote my prompts to Claude Code in Spanish. Every prompt below is an English translation made by Claude Code from my session transcript, kept as close to what I wrote as possible, informal wording included. The short *AI note* under each prompt was also written by Claude Code, so both are AI-generated text. The original Spanish prompts are kept in my Claude Code session transcript. Sections marked ✍️ are mine to write.

## ✍️ To complete myself

- [ ] Why I chose 3D air drawing over the ABB robot idea.
- [ ] The code I wrote or substantially modified myself (file, function, what and why).
- [ ] Time spent per working session.
- [ ] Any other tool I used that is not listed below.

## Tools and models

| Tool | What I used it for |
|---|---|
| Claude Code (desktop app, Code tab), model **Claude Opus 5.5** (`claude-opus-5-5`) | Reading the assignment, planning, writing almost all the code, tests and the CI workflow, debugging, code reviews, frame-by-frame video analysis, translating my prompts for this log |
| Claude Code's built-in browser pane | Running the app on localhost, screenshots, measuring MediaPipe output on test videos, looking at my visual references |
| Dev-only diagnostic relay (`src/devLog.js` + Vite plugin) | Letting the AI read the state of my Chrome tab from the dev server terminal |
| Google Chrome | Testing with my real webcam |
| Claude in Chrome extension | Tried; it never connected |

## Who wrote what

- **AI (Claude Code):** nearly all of `src/`, `tests/`, `index.html`, `src/style.css`, `vite.config.js` and `.github/workflows/test.yml`.
- **Offered to me, then delegated to the AI on purpose:** `estimateDepth` and the automatic depth in `src/depth.js` (prompt #6) and the One Euro filter in `src/smoothing.js` (prompt #32). Both file headers say they were written by AI.
- **Reserved for me:** `isPinching()` in `src/gestures.js` (still a TODO).
- ✍️ **Written or substantially modified by me:** _(to fill in)_

## Development log

Times are US Eastern. One Claude Code session, from Sun Nov 22 to Mon Nov 23, 2026.

### Understanding the assignment and choosing the idea

**#1 · Sun 11/22 · 1:13 PM**

Prompt (translated from Spanish):
```text
WHAT DO I HAVE TO DO?
```

*AI note:* AI read the assignment PDF and summarized the deliverables, what is graded and a suggested schedule.

**#2 · Sun 11/22 · 1:18 PM**

Prompt (translated from Spanish):
```text
I already have an idea: I want to do something with MediaPipe + recognition. It could be a game that tracks your hands so they draw things in three dimensions, with ASCII art and visual filters. That's one idea. The other idea is to do something with ABB 120 robots where, through MediaPipe recognition, it can do something or move it. What do you think?
```

*AI note:* AI compared the two ideas (3D air drawing with MediaPipe vs. moving an ABB IRB 120 robot with MediaPipe) and asked which one to build.

**#3 · Sun 11/22 · 1:21 PM**

Prompt (translated from Spanish):
```text
Yes, 3D drawing
```

*AI note:* AI scaffolded the first version: Vite + MediaPipe hand tracking drawing on a flat canvas, the first tests and the GitHub Actions workflow. It left three functions as stubs for me to write (`estimateDepth` in depth.js, `createSmoother` in smoothing.js, `isPinching` in gestures.js) and suggested possible game mechanics.

### From 2D to 3D, and the visual direction

**#4 · Sun 11/22 · 1:36 PM**

Prompt (translated from Spanish):
```text
I'm going to do the push and commit and everything
but the app is 2D, I want it to be something 3D, I want it to be something like this https://threejs.org/examples/webgl_postprocessing_pixel.html
```

*AI note:* AI rebuilt the scene in Three.js after the reference: pixelated post-processing pass, orbit camera, floor with shadows, a 3D hand skeleton, and strokes resampled so they don't break or pile up (3 new tests).

**#5 · Sun 11/22 · 1:44 PM**

Prompt (translated from Spanish):
```text
but my hand only draws in 2D and not 3D
```

*AI note:* AI explained that strokes stayed on a vertical plane because `estimateDepth()` (my stub) still returned 0, and offered it to me to write, with suggested tests.

**#6 · Sun 11/22 · 1:44 PM**

Prompt (translated from Spanish):
```text
You write it
```

*AI note:* AI wrote depth.js (depth from the apparent palm size) at my request and marked the file header as AI-written.

**#7 · Sun 11/22 · 1:48 PM**

Prompt (translated from Spanish):
```text
it doesn't understand the hand in three dimensions, and what I'd like is a menu that lets me turn on different hands or choose which fingers it lets me use
```

*AI note:* AI added a settings menu (which hand and which fingers draw), near/far depth calibration and a better 3D hand; tests went from 14 to 22. The next prompt (#8) arrived during this turn and was handled together.

**#8 · Sun 11/22 · 1:50 PM** · *sent while the AI was still working*

Prompt (translated from Spanish):
```text
https://www.instagram.com/p/DgB2r1oBEVM/ I want it to look graphically something like this
```

*AI note:* AI opened the post in its built-in browser (a laser point-cloud sculpture) and switched the look to a glowing orange point cloud on black.

**#9 · Sun 11/22 · 2:11 PM**

Prompt (translated from Spanish):
```text
ufff awesome, but I want you to generate lines for me, or to be able to generate, like, a menu that lets me turn on what I want, and also another ASCII filter with that same aesthetic and colors in that style, and something to select different colors. I want the main one to stay like this, but I also added these geometric references for you, but add a menu that lets me see more options,


also super important that I can also play with hand control, facial ones, and the full body. The first section is this one and then drawing, and for drawing to be different: if I press space it stays on and if I press it again I turn it off
```
_(attached 2 images)_

*AI note:* AI added the Filaments (lines) and Geometric brushes, an ASCII filter in the same style, colour palettes, a bigger numbered menu, face and full-body tracking next to hands, and Space as an on/off drawing toggle.

**#10 · Sun 11/22 · 2:24 PM**

Prompt (translated from Spanish):
```text
but keep this kind of generation and the colors you showed me as they are, and I don't know what's happening but it isn't drawing for me
```
_(attached 1 image)_

*AI note:* AI restored that look as the default (Laser palette, Dust brush, Glow filter), made the floor ring big again, moved the drawing logic into pens.js (5 tests) and asked for the on-screen status line.

### "It doesn't draw": debugging in my Chrome

**#11 · Sun 11/22 · 2:29 PM**

Prompt (translated from Spanish):
```text
I don't know why I'm not drawing
```

*AI note:* AI added a diagnostic status line (camera / model / detected / draw) and a message when the app's JavaScript does not load.

**#12 · Sun 11/22 · 2:34 PM**

Prompt (translated from Spanish):
```text
I press space but it doesn't draw
```

*AI note:* AI added a big DRAWING ON/OFF toast and a bottom notice when drawing is on but nothing is detected, and offered to look at my Chrome tab.

**#13 · Sun 11/22 · 2:36 PM**

Prompt (translated from Spanish):
```text
Yes, check Chrome
```

**#14 · Sun 11/22 · 2:36 PM**

Prompt (translated from Spanish):
```text
I already connected Chrome
```

**#15 · Sun 11/22 · 2:37 PM**

Prompt (translated from Spanish):
```text
Retry Chrome
```

**#16 · Sun 11/22 · 2:37 PM**

Prompt (translated from Spanish):
```text
Claude's browser
```

*AI note:* The Claude in Chrome extension never connected (no browser listed for my account), so we switched to Claude's built-in browser. AI reloaded it and gave me steps.

**#17 · Sun 11/22 · 2:38 PM**

Prompt (translated from Spanish):
```text
it won't let me connect the camera in Claude, how do I turn it on
```

*AI note:* The built-in browser cannot get camera permission. AI added a dev-only diagnostic relay (src/devLog.js + a Vite plugin): my Chrome tab posts its state to the local dev server and the AI reads it in the terminal. Nothing leaves the computer and it is not in the build.

**#18 · Sun 11/22 · 2:39 PM**

Prompt (translated from Spanish):
```text
Done, check
```

*AI note:* From the relay, AI found Space was un-checking the focused "Index" checkbox. It fixed the Space handling and made drawing switch the index finger on if nothing is selected (2 tests).

**#19 · Sun 11/22 · 2:41 PM**

Prompt (translated from Spanish):
```text
I already tried before and it let me draw, now it doesn't, look, I have draw turned on
```
_(attached 1 image)_

*AI note:* AI found the real cause: a visibility filter dropped every hand point because MediaPipe reports visibility 0 for hands. The filter now applies only to the body; regression test added (42 tests).

### Depth, full body and video analysis

**#20 · Sun 11/22 · 2:46 PM**

Prompt (translated from Spanish):
```text
it looks really good, but I think I'm only drawing on one single plane, like it isn't understanding depth very well
```
_(attached 1 image)_

*AI note:* AI made depth calibrate itself automatically from my range of movement, added depth guides (a line from each cursor to the floor) and auto-rotate (6 tests, 48 total).

**#21 · Sun 11/22 · 2:58 PM**

Prompt (translated from Spanish):
```text
it's really cool, but I feel the depth thing is still very confusing. Also, I think the plus would be being able to turn on a motion system that tracks my body, or that I can add a video, analyze it and see the timeline of the movement while the generation moves upward or to the side
```

*AI note:* AI added video files as input (Load video…) with a timeline (play/pause, scrub, 0.25–2× speed, motion graph with the peak marked), time flow (the drawing drifts up, sideways or back so movement becomes a shape) and an echo skeleton option. Recorded videos are not mirrored. Tests for the motion analysis.

### Running it, a fixed menu and a code review

**#22 · Sun 11/22 · 4:59 PM**

Prompt (translated from Spanish):
```text
run the program

don't upload it and don't ask me to upload it, I'm going to do it myself
```

*AI note:* AI started the dev server and saved "never commit, push or deploy" to its memory.

**#23 · Sun 11/22 · 5:06 PM**

Prompt (translated from Spanish):
```text
YOU CHANGE THE LOOK OF THE WHOLE MENU WHEN I SELECT A FILTER. KEEP THE MENU FIXED LIKE THE FIRST ONE IN ALL THE VIEWS
```

*AI note:* AI made the interface colour fixed (it was following the palette) and the menu background solid, so it looks the same with every palette and filter. #24 arrived during this turn.

**#24 · Sun 11/22 · 5:06 PM** · *sent while the AI was still working*

Prompt (translated from Spanish):
```text
Give me more ideas: what else can I do? or improve. Give the code a full review
```

*AI note:* AI reviewed the whole codebase and listed bugs plus ideas (recording + GLB export, pinch gestures, undo, sound-reactive, game mode, ABB RAPID export, presets).

**#25 · Sun 11/22 · 5:08 PM**

Prompt (translated from Spanish):
```text
Yes, fix them
```

*AI note:* AI fixed the review findings: memory growth (growable buffers, growable.js + 2 tests), a misleading message when WebGL is unavailable, a texture leak when changing palette, the retry button after a failed video, and all filters on at once in a fresh scene.

**#26 · Sun 11/22 · 5:49 PM**

Prompt (translated from Spanish):
```text
run it again, it's not working
```

*AI note:* This reply failed with a network error (API server unreachable).

**#27 · Sun 11/22 · 5:53 PM**

Prompt (written in English):
```text
Try again
```

*AI note:* AI found the "could not load body model" error in my Chrome was transient (gone after a reload), made model-loading errors detailed (GPU or CPU, time, reason) and fixed a retry loop in the diagnostic relay.

**#28 · Sun 11/22 · 7:26 PM**

Prompt (translated from Spanish):
```text
teach me how to run the app
```

*AI note:* AI wrote step-by-step instructions: install, `npm run dev`, Start camera / Use a video file, the keys, `npm test`, `npm run build`, `npm run preview`.

### Testing with real videos: depth jumps and jitter

**#29 · Sun 11/22 · 7:35 PM**

Prompt (translated from Spanish):
```text
@"C:\Users\diego\OneDrive\Desktop\6539124-hd_1920_1080_25fps.mp4"
there's a problem, look: I loaded this video and it gets confused with the depth, it jumps
```

*AI note:* AI analysed my video frame by frame with the real MediaPipe model in its browser. Depth jumped when the dancer turned (shoulder width shrinks); fixed with max(shoulder width, torso × 0.66), a median filter, less per-joint depth for the body and a teleport guard. Big jumps (> 1.5 units) went from 7 to 0; 62 tests. The temporary video copy was deleted.

**#30 · Sun 11/22 · 7:45 PM**

Prompt (translated from Spanish):
```text
did you fix it?
```

*AI note:* AI answered with the numbers, but said it had not seen it running in my Chrome and asked me to reload the video there.

**#31 · Sun 11/22 · 7:49 PM**

Prompt (translated from Spanish):
```text
it improved but it still moves weirdly
```

*AI note:* AI added a visibility gate with hysteresis for body joints (fewer broken strokes) and measured the wrists shaking 3× more than the head. It offered `createSmoother()` to me as my part.

**#32 · Sun 11/22 · 7:51 PM**

Prompt (translated from Spanish):
```text
You write it
```

*AI note:* AI wrote smoothing.js (One Euro filter with a median pre-filter) at my request and marked the file as AI-written; 6 tests (69 total).

**#33 · Sun 11/22 · 8:49 PM**

Prompt (translated from Spanish):
```text
Check for problems, I want everything to be perfect
```

*AI note:* AI reviewed again and fixed 10 issues, e.g. Ctrl+C clearing the drawing, a line across the scene when a video loops, echo stamping while paused, labels hidden under the menu, narrow-window layout, an unhandled play() error, unused code.

**#34 · Sun 11/22 · 9:05 PM**

Prompt (translated from Spanish):
```text
https://www.youtube.com/watch?v=lQvDAsBZLUY
can you download this video into the same folder
```

*AI note:* AI did not download the YouTube video. It suggested free-licence clips (Pexels, Pixabay, Mixkit), YouTube Studio if the video were mine, or recording my own. The next prompt uses a copy I got myself, only for local testing.

**#35 · Sun 11/22 · 9:22 PM**

Prompt (translated from Spanish):
```text
@"C:\Users\diego\OneDrive\Desktop\YTSave.to_YouTube_Media_lQvDAsBZLUY_Payton-Pritchard-s-Stationary-Ball-Handling-Routine_002_720p.mp4"
I loaded this video and it moves a lot, and the person has their feet still
```

*AI note:* AI found each camera frame could be processed more than once and that depth smoothing was per frame instead of per second. It fixed both, widened the automatic depth range for the body and added a median. With the player's feet still, ankle movement went from 2.84 to 0.95 units/s; 71 tests. A camera cut at 17.4 s can't be told apart from real movement.

**#36 · Sun 11/22 · 9:34 PM**

Prompt (translated from Spanish):
```text
still wrong, like it doesn't understand the body's depth
```

*AI note:* The previous fix had flattened the body. AI switched to MediaPipe's 3D world landmarks (metres) for per-joint depth, anchored at the ankles: wrists in front of the hips went from 0.78 to 2.53 units; 77 tests.

### Session 2: gravity and documentation

**#37 · Mon 11/23 · 11:40 AM**

Prompt (translated from Spanish):
```text
I love it. I want a button that turns on gravity so all the floating points fall to the floor
```

*AI note:* AI added the GRAVITY button and the G key (gravity.js + 6 tests, 83 total): every brush falls to the floor, bounces a little and rests; strokes drawn while it is on fall like rain.

**#38 · Mon 11/23 · 1:33 PM**

Prompt (translated from Spanish):
```text
show me the prompt log
```

*AI note:* AI drafted this file from the session transcript: the prompts were copied by a script, the notes were written by the AI.

**#39 · Mon 11/23 · 1:42 PM**

Prompt (translated from Spanish):
```text
but it has to be all in English
```

*AI note:* AI added an English translation to every prompt, next to the Spanish original.

**#40 · Mon 11/23 · 1:45 PM**

Prompt (translated from Spanish):
```text
English only
```

*AI note:* AI removed the Spanish originals so the log is English only, and noted at the top that the prompts are translations.
