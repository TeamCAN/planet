import assert from 'node:assert/strict';
import { DirectionalLight, Group, PerspectiveCamera, Quaternion, RenderTarget, Scene, Vector3, Vector4 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { createRearViewCamera, getRearViewEyeHeight, getRearViewRect, updateRearViewCamera } from '../features/camera/rearView/rearViewCamera';
import { RearViewPass } from '../features/camera/rearView/RearViewPass';

function near(actual: number, expected: number) { assert.ok(Math.abs(actual - expected) < 1e-5, `${actual} != ${expected}`); }
const rear = createRearViewCamera();
near(2 * Math.atan(Math.tan(rear.fov * Math.PI / 360) * rear.aspect) * 180 / Math.PI, 105);
for (const tilt of [0, Math.PI / 3, Math.PI / 2, Math.PI]) {
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), tilt);
  const up = new Vector3(0, 1, 0).applyQuaternion(rotation);
  const position = up.clone().multiplyScalar(500);
  for (const pitch of [0, 0.9, -0.9, Math.PI / 2, -Math.PI / 2]) {
    const main = new PerspectiveCamera();
    main.quaternion.copy(rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch));
    updateRearViewCamera(rear, main, position, up);
    near(rear.position.distanceTo(position), 1);
    near(rear.getWorldDirection(new Vector3()).dot(new Vector3(0, 0, 1).applyQuaternion(rotation)), 1);
    near(rear.up.dot(up), 1);
  }
}
for (const [width, height] of [[1920, 1080], [640, 480], [320, 200], [160, 80]]) {
  const rect = getRearViewRect(width, height);
  assert.ok(rect.left >= 0 && rect.top >= 0 && rect.left + rect.width <= width && rect.top + rect.height <= height);
  near(rect.width / rect.height, rear.aspect);
}
assert.ok(getRearViewRect(1920, 1080).top >= 100, 'must avoid the existing compass');

await RAPIER.init();
const physics = new RAPIER.World({ x: 0, y: 0, z: 0 });
const body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
physics.createCollider(RAPIER.ColliderDesc.ball(0.4).setCollisionGroups((0x0002 << 16) | 0xffff), body);
physics.step();
near(getRearViewEyeHeight(physics, new Vector3(), new Vector3(0, 1, 0), 1, body), 1);
const ceiling = physics.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.1, 1).setTranslation(0, 0.8, 0).setCollisionGroups((0x0008 << 16) | 0xffff));
physics.step();
near(getRearViewEyeHeight(physics, new Vector3(), new Vector3(0, 1, 0), 1, body), 0.62);
physics.removeCollider(ceiling, false);
physics.free();

// Exercise renderer state restoration and the 20Hz limit without requiring a GPU.
const scene = new Scene();
const local = new Group(); local.userData.excludeFromRearView = true; scene.add(local);
const alreadyHidden = new Group(); alreadyHidden.visible = false; alreadyHidden.userData.excludeFromRearView = true; scene.add(alreadyHidden);
const light = new DirectionalLight(); light.shadow.autoUpdate = true; light.shadow.needsUpdate = true; scene.add(light);
const originalTarget = new RenderTarget(640, 480);
const originalMrt = {};
const viewport = new Vector4(3, 4, 600, 400), scissor = new Vector4(10, 20, 200, 150);
let target: RenderTarget | null = originalTarget, mrt: object | null = originalMrt, scissorTest = true;
let rearRenders = 0, compositeRenders = 0, fail = false;
const renderer = {
  autoClear: true, toneMapping: 4, outputColorSpace: 'srgb',
  getRenderTarget: () => target, setRenderTarget: (value: RenderTarget | null) => { target = value; },
  getMRT: () => mrt, setMRT: (value: object | null) => { mrt = value; },
  getViewport: (out: Vector4) => out.copy(viewport),
  setViewport: (value: Vector4 | number, y?: number, width?: number, height?: number) => {
    if (typeof value === 'number') viewport.set(value, y!, width!, height!); else viewport.copy(value);
  },
  getScissor: (out: Vector4) => out.copy(scissor), setScissor: (value: Vector4) => { scissor.copy(value); },
  getScissorTest: () => scissorTest, setScissorTest: (value: boolean) => { scissorTest = value; },
  getSize: (out: { set: (x: number, y: number) => unknown }) => out.set(640, 480),
  render: (value: Scene) => {
    if (value === scene) {
      rearRenders++;
      assert.equal(local.visible, false); assert.equal(alreadyHidden.visible, false);
      assert.equal(light.shadow.autoUpdate, false); assert.equal(light.shadow.needsUpdate, false);
      assert.equal(mrt, null);
      if (fail) throw new Error('simulated rear render failure');
    } else { compositeRenders++; assert.equal(renderer.autoClear, false); }
  },
};
function restored() {
  assert.equal(target, originalTarget); assert.equal(mrt, originalMrt);
  assert.equal(renderer.autoClear, true); assert.equal(renderer.toneMapping, 4); assert.equal(renderer.outputColorSpace, 'srgb');
  assert.equal(scissorTest, true); assert.deepEqual(viewport.toArray(), [3, 4, 600, 400]); assert.deepEqual(scissor.toArray(), [10, 20, 200, 150]);
  assert.equal(local.visible, true); assert.equal(alreadyHidden.visible, false);
  assert.equal(light.shadow.autoUpdate, true); assert.equal(light.shadow.needsUpdate, true);
}
const pass = new RearViewPass();
try {
  pass.render(renderer as unknown as WebGPURenderer, scene, 0); restored();
  pass.render(renderer as unknown as WebGPURenderer, scene, 49); restored();
  assert.equal(rearRenders, 1); assert.equal(compositeRenders, 2);
  pass.render(renderer as unknown as WebGPURenderer, scene, 50); restored(); assert.equal(rearRenders, 2);
  fail = true;
  assert.throws(() => pass.render(renderer as unknown as WebGPURenderer, scene, 100), /simulated rear render failure/);
  restored(); assert.equal(pass.needsUpdate(100), true, 'failed renders must not delay a retry');
} finally { pass.dispose(); originalTarget.dispose(); }
console.log('Rear view heading, planet up, vertical aim, eye collision, layout, throttling and renderer restoration passed.');
