import { Quaternion, Vector3 } from 'three';

type Point = { x: number; y: number; z: number };
const EPSILON = 1e-8;

export function getDamageDirection(source: Point | null | undefined, position: Point, up: Point): Vector3 | null {
  if (!source || ![source.x, source.y, source.z, position.x, position.y, position.z, up.x, up.y, up.z].every(Number.isFinite)) return null;
  const normal = new Vector3().copy(up);
  if (normal.lengthSq() < EPSILON) return null;
  normal.normalize();
  const direction = new Vector3().copy(source).sub(position).projectOnPlane(normal);
  return direction.lengthSq() < EPSILON ? null : direction.normalize();
}

/** Radians clockwise from screen top: front=0, right=PI/2, rear=PI. */
export function getDamageDirectionAngle(direction: Point, cameraRotation: Quaternion, up: Point): number | null {
  const normal = new Vector3().copy(up);
  if (!Number.isFinite(normal.lengthSq()) || normal.lengthSq() < EPSILON) return null;
  normal.normalize();
  const incoming = new Vector3().copy(direction).projectOnPlane(normal);
  if (!Number.isFinite(incoming.lengthSq()) || incoming.lengthSq() < EPSILON) return null;
  const forward = new Vector3(0, 0, -1).applyQuaternion(cameraRotation).projectOnPlane(normal);
  if (forward.lengthSq() < EPSILON) {
    const cameraRight = new Vector3(1, 0, 0).applyQuaternion(cameraRotation).projectOnPlane(normal);
    forward.crossVectors(normal, cameraRight);
  }
  if (!Number.isFinite(forward.lengthSq()) || forward.lengthSq() < EPSILON) return null;
  forward.normalize();
  const right = new Vector3().crossVectors(forward, normal).normalize();
  return Math.atan2(incoming.dot(right), incoming.dot(forward));
}

export function isRearDamageDirection(direction: Point, cameraRotation: Quaternion, up: Point): boolean {
  const angle = getDamageDirectionAngle(direction, cameraRotation, up);
  return angle !== null && Math.abs(angle) >= Math.PI * 2 / 3;
}
