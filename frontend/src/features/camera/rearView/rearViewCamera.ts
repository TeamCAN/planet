import { PerspectiveCamera, Vector3, type Camera, type Vector3Like } from 'three';
import { Ray, type RigidBody, type World } from '@dimforge/rapier3d-compat';
import { WATER_DEPTH_EXCLUDED_LAYER, WATER_RENDER_LAYER } from '@/features/planet/renderLayers';

export const REAR_VIEW_TARGET_WIDTH = 512;
export const REAR_VIEW_TARGET_HEIGHT = 160;
export const REAR_VIEW_INTERVAL_MS = 50;
export const REAR_VIEW_ASPECT = REAR_VIEW_TARGET_WIDTH / REAR_VIEW_TARGET_HEIGHT;

const normal = new Vector3();
const forward = new Vector3();
const right = new Vector3();
const lookAt = new Vector3();
const eyeRay = new Ray(new Vector3(), new Vector3(0, 1, 0));
const CAMERA_COLLISION_GROUPS = (0x8000 << 16) | 0x0009;

export function getRearViewEyeHeight(
  world: World, position: Vector3Like, up: Vector3Like, height: number, body?: RigidBody,
): number {
  eyeRay.origin = position;
  eyeRay.dir = up;
  const hit = world.castRay(eyeRay, height, true, undefined, CAMERA_COLLISION_GROUPS, undefined, body);
  return hit ? Math.max(0, hit.timeOfImpact - 0.08) : height;
}

export function createRearViewCamera(): PerspectiveCamera {
  // Three's fov is vertical; the mirror's horizontal field of view is 105 degrees.
  const verticalFov = 2 * Math.atan(Math.tan(105 * Math.PI / 360) / REAR_VIEW_ASPECT) * 180 / Math.PI;
  const camera = new PerspectiveCamera(verticalFov, REAR_VIEW_ASPECT, 0.05, 400);
  camera.name = 'RearViewCamera';
  camera.userData.skipShadowUpdates = true;
  camera.layers.enable(WATER_RENDER_LAYER);
  camera.layers.enable(WATER_DEPTH_EXCLUDED_LAYER);
  return camera;
}

/** Rear view follows heading on the local tangent plane, independently of aim pitch. */
export function updateRearViewCamera(
  rear: PerspectiveCamera, main: Camera, position: Vector3Like, up: Vector3Like, eyeHeight = 1,
): void {
  normal.copy(up).normalize();
  main.getWorldDirection(forward).projectOnPlane(normal);
  if (forward.lengthSq() < 1e-8) {
    right.setFromMatrixColumn(main.matrixWorld, 0).projectOnPlane(normal);
    forward.crossVectors(normal, right);
  }
  forward.normalize().negate();
  rear.position.copy(position).addScaledVector(normal, eyeHeight);
  rear.up.copy(normal);
  lookAt.copy(rear.position).add(forward);
  rear.lookAt(lookAt);
  rear.updateMatrixWorld();
}

export function getRearViewRect(width: number, height: number, scale = 1) {
  const viewWidth = Math.max(1, Math.min(300, width - 24, (height - 24) * REAR_VIEW_ASPECT));
  const viewHeight = viewWidth / REAR_VIEW_ASPECT;
  return {
    left: (width - viewWidth * scale) / 2,
    top: Math.max(2, Math.min(Math.max(100, height * 0.03), height - viewHeight - 12)),
    width: viewWidth * scale,
    height: viewHeight * scale,
  };
}
