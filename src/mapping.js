/**
 * Convert a MediaPipe normalized landmark into Three.js world coordinates.
 *
 * MediaPipe gives:
 *   x, y  position in the camera image, in [0, 1], origin at the top-left, y down
 *   z     depth relative to the wrist (hands), the face centre (face) or the
 *         hips (body), on roughly the same scale as x; negative = closer to
 *         the camera
 *
 * The world has the drawing plane centred at the origin, y up, and +z
 * pointing toward the viewer. The webcam preview is mirrored like a selfie
 * camera, so x is flipped: moving your hand to your right moves the point to
 * the right on screen.
 *
 * The landmark's own z gives the hand, face or body its 3D shape; `depth`
 * moves the whole thing toward or away from the viewer.
 *
 * @param {{x: number, y: number, z?: number}} landmark
 * @param {{width: number, height: number}} plane  drawing-plane size in world units
 * @param {number} [depth=0]  z of the landmark's origin in world units (0 = on the plane)
 * @param {number} [zScale=1] how strongly the landmark's own z is applied
 * @param {boolean} [mirror=true] flip x like a selfie camera (live webcam);
 *   a loaded video file is shown as recorded, so it is not mirrored
 * @returns {{x: number, y: number, z: number}}
 */
export function landmarkToWorld(landmark, plane, depth = 0, zScale = 1, mirror = true) {
  return {
    x: (mirror ? 0.5 - landmark.x : landmark.x - 0.5) * plane.width,
    y: (0.5 - landmark.y) * plane.height,
    // z uses the same scale as x, so it is scaled by the plane width too.
    z: depth - (landmark.z ?? 0) * plane.width * zScale,
  };
}

/**
 * Convert a whole skeleton to world coordinates.
 *
 * x and y always come from the image, so the skeleton lines up with the
 * video. For depth there are two cases:
 *   - with the model's 3D skeleton in metres (`world`, body only) and how
 *     many image heights a metre spans (`imageHeightsPerMetre`), each joint's
 *     depth is its real distance in front of / behind the hips, converted to
 *     world units at the same scale as x and y. The body keeps true 3D
 *     proportions: an arm reaching 40 cm toward the camera sticks out 40 cm.
 *   - otherwise the image landmark's own z is used, scaled by `zScale`.
 *
 * @param {Array<{x,y,z}>} landmarks  image landmarks
 * @param {{width: number, height: number}} plane
 * @param {object} [options]
 * @param {number} [options.depth=0]  how far the whole thing is toward the viewer
 * @param {number} [options.zScale=1]  weight of the image z (when there is no 3D skeleton)
 * @param {boolean} [options.mirror=true]
 * @param {Array<{x,y,z}>} [options.world]  3D skeleton in metres (MediaPipe worldLandmarks)
 * @param {number} [options.imageHeightsPerMetre=0]  from depth.js bodyImageScale
 * @param {number[]} [options.anchor]  joints that sit exactly at `depth` (e.g. the
 *   ankles). The 3D skeleton's own origin is between the hips, which sway when
 *   someone dribbles or dances; anchoring at planted feet keeps them still
 *   (in a ball-handling video, still ankles moved 1.13 instead of 1.61 units/s)
 *   while the rest of the body keeps its real depth relative to them.
 */
export function skeletonToWorld(
  landmarks,
  plane,
  { depth = 0, zScale = 1, mirror = true, world = null, imageHeightsPerMetre = 0, anchor = [] } = {},
) {
  const useWorld = !!world && imageHeightsPerMetre > 0;
  // metres -> image heights -> world units (one image height = plane.height units)
  const unitsPerMetre = imageHeightsPerMetre * plane.height;
  const anchorPoints = useWorld ? anchor.map((i) => world[i]).filter(Boolean) : [];
  const originZ = anchorPoints.length ? anchorPoints.reduce((sum, p) => sum + p.z, 0) / anchorPoints.length : 0;
  return landmarks.map((landmark, i) => {
    const point = landmarkToWorld(landmark, plane, depth, useWorld ? 0 : zScale, mirror);
    // MediaPipe's world z: negative = closer to the camera; ours: positive = toward the viewer.
    if (useWorld && world[i]) point.z = depth - (world[i].z - originZ) * unitsPerMetre;
    return point;
  });
}

/**
 * Size of a drawing plane with the same aspect ratio as the camera, so a
 * circle drawn in the air stays a circle on screen.
 */
export function planeForAspect(aspect, height = 10) {
  if (!Number.isFinite(aspect) || aspect <= 0) {
    aspect = 16 / 9;
  }
  return { width: height * aspect, height };
}
