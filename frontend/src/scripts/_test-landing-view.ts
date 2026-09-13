import assert from 'node:assert/strict';
import { Euler, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { readLandingHeading, remapLandingView } from '../features/camera/landingView';

const initialRotation = new Quaternion().setFromEuler(new Euler(0.2, 1.1, -0.15));
const initialFrame = new Matrix4().compose(new Vector3(0, 7, 35), initialRotation, new Vector3(0.84, 0.84, 0.84));
const inverse = initialFrame.clone().invert();
const localEye = new Vector3(20, 507, 30);
const localLook = new Vector3(20, 500, 0);
const localUp = new Vector3(20, 500, 0).normalize();
const localLandmark = new Vector3(24, 502, 0);
const createCamera = () => {
  const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 20000);
  camera.position.copy(localEye).applyMatrix4(initialFrame);
  camera.up.copy(localUp).transformDirection(initialFrame);
  camera.lookAt(localLook.clone().applyMatrix4(initialFrame));
  camera.updateMatrixWorld();
  return camera;
};
const original = createCamera();
const expectedProjection = localLandmark.clone().applyMatrix4(initialFrame).project(original);
for (const progress of [0, 0.1, 0.5, 0.9, 1]) {
  const rotation = initialRotation.clone().slerp(new Quaternion(), progress);
  const frame = new Matrix4().compose(
    new Vector3(0, 7, 35).multiplyScalar(1 - progress),
    rotation,
    new Vector3().setScalar(0.84 + 0.16 * progress),
  );
  const camera = createCamera();
  const look = localLook.clone().applyMatrix4(initialFrame);
  remapLandingView(camera, look, frame.clone().multiply(inverse));
  camera.lookAt(look);
  camera.updateMatrixWorld();
  const projected = localLandmark.clone().applyMatrix4(frame).project(camera);
  assert.ok(Math.abs(projected.x - expectedProjection.x) < 1e-10);
  assert.ok(Math.abs(projected.y - expectedProjection.y) < 1e-10);
  if (progress === 1) {
    assert.ok(camera.position.distanceTo(localEye) < 1e-10, 'Landing endpoint must equal gameplay coordinates');
    assert.ok(look.distanceTo(localLook) < 1e-10);
  }
  const normal = new Vector3(0.2, 0.8, 0.4).normalize();
  const sun = new Vector3(1, 0.3, -0.2).normalize();
  const brightness = normal.dot(sun);
  assert.ok(Math.abs(normal.applyQuaternion(rotation).dot(sun.applyQuaternion(rotation)) - brightness) < 1e-10);
}

for (const up of [new Vector3(0, 1, 0), new Vector3(0, -1, 0), new Vector3(1, 2, 3).normalize()]) {
  const camera = new PerspectiveCamera();
  camera.up.copy(up);
  camera.position.set(5, 10, 20);
  camera.lookAt(0, 0, 0);
  const expectedDirection = camera.getWorldDirection(new Vector3());
  const heading = new Vector3();
  const pitch = readLandingHeading(camera, up, heading);
  const right = new Vector3().crossVectors(heading, up).normalize();
  const reconstructed = heading.clone().applyAxisAngle(right, pitch);
  assert.ok(reconstructed.distanceTo(expectedDirection) < 1e-10, 'Follow-camera heading must preserve landing pitch and yaw');
}
console.log('Landing view: projected landmarks, gameplay endpoint, light direction and camera heading passed.');
