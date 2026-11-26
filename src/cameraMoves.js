/**
 * CAMERA MOVES: plays the moves and lens changes from shots.js on the
 * Three.js camera, and hands the camera back to the mouse when they end.
 * Written by Claude Code (AI) at the author's request; see prompt_log.md.
 *
 * While a move plays, OrbitControls is not updated (it would pull the camera
 * back to where the mouse left it); this module places the camera itself.
 * Grabbing the view with the mouse stops the move where it is.
 */
import * as THREE from 'three';
import {
  SHOTS,
  DEFAULT_LENS,
  createMove,
  lensKeys,
  homeKeys,
  distanceLimits,
  handheldShake,
} from './shots.js';

const DEG = Math.PI / 180;

/** The camera must already have the field of view of DEFAULT_LENS (see fovForLens). */
export function createCameraMoves(camera, controls) {
  let lens = DEFAULT_LENS; // focal length (mm) the camera has when no move is playing
  let playing = null; // { name, move, time }
  let handheld = false;
  let clock = 0; // seconds, drives the handheld shake

  const spherical = new THREE.Spherical();
  const offset = new THREE.Vector3();

  /** Where the camera is now, as a pose (see shots.js). */
  function currentPose() {
    offset.copy(camera.position).sub(controls.target);
    spherical.setFromVector3(offset);
    return {
      az: spherical.theta / DEG,
      el: 90 - spherical.phi / DEG,
      distance: spherical.radius,
      lens,
      target: { x: controls.target.x, y: controls.target.y, z: controls.target.z },
    };
  }

  function applyPose(pose) {
    controls.target.set(pose.target.x, pose.target.y, pose.target.z);
    spherical.set(pose.distance, (90 - pose.el) * DEG, pose.az * DEG);
    camera.position.setFromSpherical(spherical).add(controls.target);
    camera.lookAt(controls.target);
    if (camera.fov !== pose.fov) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
  }

  /** Mouse-wheel zoom limits that fit the current lens. */
  function updateLimits() {
    const { min, max } = distanceLimits(lens, camera.position.distanceTo(controls.target));
    controls.minDistance = min;
    controls.maxDistance = max;
  }

  updateLimits();
  const home = currentPose();

  /** Stop the move where it is; the lens it had reached becomes the camera's lens. */
  function stop() {
    if (!playing) return;
    lens = playing.move.poseAt(playing.time).focal;
    playing = null;
    updateLimits();
  }

  /** @param {(start: object) => Array} keysFor  builds the keyframes from the starting pose */
  function play(name, keysFor) {
    stop(); // a move started during another one begins from where that one is
    const start = currentPose();
    playing = { name, move: createMove(keysFor(start), start), time: 0 };
  }

  // Dragging or scrolling the view takes the camera back.
  controls.addEventListener('start', stop);

  /**
   * Call once per frame instead of controls.update().
   * @param {number} dt seconds since the last frame
   */
  function update(dt) {
    clock += dt;
    if (playing) {
      playing.time += dt;
      applyPose(playing.move.poseAt(playing.time));
      if (playing.time >= playing.move.duration) stop();
    } else {
      controls.update(); // also points the camera at the target again, which undoes last frame's shake
    }
    if (handheld) {
      const { yaw, pitch, roll } = handheldShake(clock);
      camera.rotateY(yaw * DEG);
      camera.rotateX(pitch * DEG);
      camera.rotateZ(roll * DEG);
    }
  }

  return {
    update,
    /** Play one of the moves in shots.js (by key, e.g. 'orbit'). */
    playShot: (name) => play(name, () => SHOTS[name].keys),
    /** Change lens, moving the camera so the drawing keeps its size. */
    setLens: (mm) => play(null, () => lensKeys(mm)),
    /** Go back to the starting view and the normal lens. */
    reset: () => play(null, (start) => homeKeys(start, home)),
    stop,
    setHandheld: (on) => {
      handheld = on;
    },
    /** For the menu and HUD: the move playing (or null) and the lens in use. */
    state: () => ({
      shot: playing?.name ?? null,
      lens: playing ? playing.move.poseAt(playing.time).focal : lens,
    }),
  };
}
