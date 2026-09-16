import { Camera, Matrix4, Vector3 } from 'three';

/** Preserve the camera/planet relationship while changing the planet's frame. */
export function remapLandingView(
  camera: Camera,
  lookAt: Vector3,
  remap: Matrix4,
): void {
  camera.position.applyMatrix4(remap);
  lookAt.applyMatrix4(remap);
  camera.up.transformDirection(remap);
}

/** Extract pitch and tangent heading without changing the incoming view. */
export function readLandingHeading(camera: Camera, up: Vector3, heading: Vector3): number {
  camera.getWorldDirection(heading);
  const elevation = Math.max(-1, Math.min(1, heading.dot(up)));
  heading.addScaledVector(up, -elevation);
  if (heading.lengthSq() < 1e-8) {
    heading.set(Math.abs(up.x) < 0.9 ? 1 : 0, Math.abs(up.x) < 0.9 ? 0 : 1, 0);
    heading.addScaledVector(up, -heading.dot(up));
  }
  heading.normalize();
  return Math.asin(elevation);
}
