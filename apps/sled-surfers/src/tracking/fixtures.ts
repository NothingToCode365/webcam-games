import { POSE_LANDMARK_COUNT, PoseIndex, type Landmark } from "./types.ts";

function blankPose(): Landmark[] {
  return Array.from({ length: POSE_LANDMARK_COUNT }, () => ({
    x: 0.5,
    y: 0.55,
    z: 0,
    visibility: 1,
  }));
}

/**
 * Child facing the camera with their right wrist raised.
 *
 * The raw webcam image is not mirrored, so the child's right side is on the
 * left of the image (small x). y grows downward, so a raised wrist has a
 * smaller y than the shoulder.
 */
export function raisedRightWristPose(): Landmark[] {
  const pose = blankPose();
  pose[PoseIndex.rightShoulder] = { x: 0.32, y: 0.48, z: 0, visibility: 1 };
  pose[PoseIndex.rightWrist] = { x: 0.2, y: 0.22, z: -0.1, visibility: 1 };
  pose[PoseIndex.leftShoulder] = { x: 0.68, y: 0.48, z: 0, visibility: 1 };
  pose[PoseIndex.leftWrist] = { x: 0.8, y: 0.7, z: 0, visibility: 1 };
  return pose;
}
