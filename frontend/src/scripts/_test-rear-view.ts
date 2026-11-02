import assert from 'node:assert/strict';
import { DirectionalLight, Group, Mesh, PerspectiveCamera, Quaternion, RenderTarget, Scene, Vector3, Vector4 } from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import type { WebGPURenderer } from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { createRearViewCamera, getRearViewEyeHeight, getRearViewRect, updateRearViewCamera } from '../features/camera/rearView/rearViewCamera';
import { RearViewPass } from '../features/camera/rearView/RearViewPass';
import { getRearViewPresentation } from '../features/camera/rearView/rearViewPresentation';
import { isRearViewActive, subscribeRearViewInvalidation } from '../features/camera/rearView/rearViewLifecycle';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { usePlanetReturnStore } from '../scenes/stores/usePlanetReturnStore';
import { createDefaultRearViewSettings } from '../features/accounts/settings/constants';
import type { RearViewSettings } from '../features/accounts/settings/types';
import { WaterNodeMaterial } from '../features/graphic/materials/WaterMaterial';
import { PlaneGeometry } from 'three';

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
const defaults = createDefaultRearViewSettings();
for (const [width, height] of [[1920, 1080], [390, 844], [160, 80]]) {
  for (const x of [0, .5, 1]) for (const y of [0, .5, 1]) {
    const settings = { ...defaults, customPosition: { x, y } };
    const rect = getRearViewRect(width, height, 1, settings);
    const aimed = getRearViewRect(width, height, .8, settings);
    assert.ok(rect.left >= 0 && rect.top >= 0 && rect.left + rect.width <= width && rect.top + rect.height <= height);
    near(rect.left + rect.width / 2, aimed.left + aimed.width / 2);
    near(rect.top + rect.height / 2, aimed.top + aimed.height / 2);
  }
}
for (const position of ['top-left', 'top-center', 'top-right'] as const) {
  for (const size of ['tiny', 'small', 'medium', 'large'] as const) {
    for (const horizontalOffset of [-0.2, 0, 0.2]) {
      for (const topMargin of [0.02, 0.25]) {
        const settings: RearViewSettings = { ...defaults, position, size, horizontalOffset, topMargin };
        for (const [width, height] of [[1920, 1080], [640, 480], [320, 200]]) {
          const insets = { top: 24, left: 16, right: 16, bottom: 20 };
          const rect = getRearViewRect(width, height, 1, settings, insets);
          const aimed = getRearViewRect(width, height, 0.8, settings, insets);
          assert.ok(rect.left >= insets.left && rect.top >= insets.top && rect.left + rect.width <= width - insets.right
            && rect.top + rect.height <= height - insets.bottom, JSON.stringify({ width, height, rect, settings }));
          near(aimed.top, rect.top);
          const anchor = position === 'top-left' ? 0 : position === 'top-right' ? 1 : 0.5;
          near(aimed.left + aimed.width * anchor, rect.left + rect.width * anchor);
          near(rect.width / rect.height, rear.aspect);
        }
      }
    }
  }
}
for (const [size, expected] of [['tiny', 120], ['small', 240], ['medium', 300], ['large', 360]] as const) {
  near(getRearViewRect(1920, 1080, 1, { ...defaults, size }).width, expected);
}
const leftLayout = getRearViewRect(1920, 1080, 1, { ...defaults, position: 'top-left' });
assert.ok(leftLayout.top < 100, 'side layouts may use the space beside the compass');
const nearCompass = getRearViewRect(1920, 1080, 1, { ...defaults, position: 'top-left', horizontalOffset: 0.2 });
assert.ok(nearCompass.top >= 100, 'horizontal adjustment must not move a mirror over the compass');
for (const [width, height] of [[640, 480], [160, 80]]) {
  const base = getRearViewRect(width, height), aimed = getRearViewRect(width, height, 0.8);
  near(aimed.top, base.top); near(aimed.left + aimed.width / 2, base.left + base.width / 2);
  near(aimed.width, base.width * 0.8); near(aimed.height, base.height * 0.8);
}
near(getRearViewPresentation(0, 0, 1000).scale, 1);
near(getRearViewPresentation(0.5, 0, 1000).scale, 0.9);
near(getRearViewPresentation(1, 0, 1000).scale, 0.8);
near(getRearViewPresentation(1, 0, 1000).opacity, 0.65);
near(getRearViewPresentation(0, 1200, 1000).flash, 1);
near(getRearViewPresentation(0, 1200, 1100).flash, 0.5);
near(getRearViewPresentation(0, 1200, 1200).flash, 0);
near(getRearViewPresentation(0, 1200, 10_000).flash, 0);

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
const waterMaterial = new WaterNodeMaterial(); waterMaterial.uniforms.uDepthEnabled.value = 1;
const waterGeometry = new PlaneGeometry(1, 1);
scene.add(new Mesh(waterGeometry, waterMaterial), new Mesh(waterGeometry, [waterMaterial]));
const originalTarget = new RenderTarget(640, 480);
const originalMrt = {};
const viewport = new Vector4(3, 4, 600, 400), scissor = new Vector4(10, 20, 200, 150);
let target: RenderTarget | null = originalTarget, mrt: object | null = originalMrt, scissorTest = true;
let rearRenders = 0, compositeRenders = 0, fail = false;
let lastComposite = new Scene();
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
      assert.equal(waterMaterial.uniforms.uDepthEnabled.value, 0, 'main camera water depth cannot be reused for a rear view');
      if (fail) throw new Error('simulated rear render failure');
    } else { compositeRenders++; lastComposite = value; assert.equal(renderer.autoClear, false); }
  },
};
function restored() {
  assert.equal(target, originalTarget); assert.equal(mrt, originalMrt);
  assert.equal(renderer.autoClear, true); assert.equal(renderer.toneMapping, 4); assert.equal(renderer.outputColorSpace, 'srgb');
  assert.equal(scissorTest, true); assert.deepEqual(viewport.toArray(), [3, 4, 600, 400]); assert.deepEqual(scissor.toArray(), [10, 20, 200, 150]);
  assert.equal(local.visible, true); assert.equal(alreadyHidden.visible, false);
  assert.equal(light.shadow.autoUpdate, true); assert.equal(light.shadow.needsUpdate, true);
  assert.equal(waterMaterial.uniforms.uDepthEnabled.value, 1, 'main view water depth must be restored, including on failure');
}
const pass = new RearViewPass();
try {
  pass.render(renderer as unknown as WebGPURenderer, scene, 0); restored();
  pass.render(renderer as unknown as WebGPURenderer, scene, 49); restored();
  assert.equal(rearRenders, 1); assert.equal(compositeRenders, 2);
  pass.render(renderer as unknown as WebGPURenderer, scene, 50); restored(); assert.equal(rearRenders, 2);
  pass.render(renderer as unknown as WebGPURenderer, scene, 51, { aimBlend: 1, rearHitUntil: 251 }); restored();
  const image = lastComposite.children[1] as Mesh;
  const frameEdge = lastComposite.children[0].children[0] as Mesh;
  near(image.scale.x, 240); near(image.scale.y, 75);
  near((image.material as MeshBasicNodeMaterial).opacity, 0.65);
  near((frameEdge.material as MeshBasicNodeMaterial).color.r, 1);
  pass.invalidate();
  pass.render(renderer as unknown as WebGPURenderer, scene, 52); restored(); assert.equal(rearRenders, 3);
  const beforeDisabled = rearRenders + compositeRenders;
  pass.render(renderer as unknown as WebGPURenderer, scene, 53, { aimBlend: 0, rearHitUntil: 0, settings: { ...defaults, enabled: false } });
  assert.equal(rearRenders + compositeRenders, beforeDisabled, 'disabled mirrors must not render or composite');
  assert.equal(pass.needsUpdate(53), true, 're-enabling forces a fresh image');
  fail = true;
  assert.throws(() => pass.render(renderer as unknown as WebGPURenderer, scene, 102), /simulated rear render failure/);
  restored(); assert.equal(pass.needsUpdate(102), true, 'failed renders must not delay a retry');
  fail = false;
  const deferredPass = new RearViewPass();
  try {
    deferredPass.render(renderer as unknown as WebGPURenderer, scene, 0); restored();
    const previousSceneRenders = rearRenders, previousCompositeRenders = compositeRenders;
    assert.equal(deferredPass.shouldUpdate(50, true), false);
    deferredPass.render(renderer as unknown as WebGPURenderer, scene, 50, undefined, false, true); restored();
    assert.equal(rearRenders, previousSceneRenders, 'deferred update uses the cached rear image');
    assert.equal(compositeRenders, previousCompositeRenders + 1, 'cached rear image still composites every display frame');
    assert.equal(deferredPass.shouldUpdate(60, false), true);
    deferredPass.render(renderer as unknown as WebGPURenderer, scene, 60); restored();
    assert.equal(rearRenders, previousSceneRenders + 1);
    assert.equal(deferredPass.needsUpdate(100), true, 'deferral preserves the original cadence deadline');
  } finally { deferredPass.dispose(); }
} finally { pass.dispose(); originalTarget.dispose(); waterGeometry.dispose(); waterMaterial.dispose(); }
const callsAfterDispose = rearRenders + compositeRenders;
pass.render(renderer as unknown as WebGPURenderer, scene, 200);
assert.equal(rearRenders + compositeRenders, callsAfterDispose);
assert.equal(pass.needsUpdate(200), false);
const disposable = new RearViewPass();
let disposals = 0;
disposable.target.addEventListener('dispose', () => disposals++);
disposable.dispose(); disposable.dispose(); assert.equal(disposals, 1);

useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
useLoadingStore.setState({ isTransitionComplete: true, isPlayerPhysicsFrozen: false, playerSpawnStatus: 'ready' });
usePlayerDeathStore.setState({ status: 'alive', respawnPending: false });
useNetworkStore.setState({ roomId: '', connectionState: 'disconnected' });
usePlanetReturnStore.setState({ phase: 'idle' });
assert.equal(isRearViewActive(false), true, 'offline gameplay is allowed');
assert.equal(isRearViewActive(true), false);
const visibility = new EventTarget();
let invalidations = 0;
const stopInvalidation = subscribeRearViewInvalidation(() => { invalidations++; }, visibility);
try {
  usePlayerDeathStore.setState({ status: 'dead' }); assert.equal(isRearViewActive(false), false);
  usePlayerDeathStore.setState({ status: 'alive', respawnPending: true }); assert.equal(isRearViewActive(false), false);
  usePlayerDeathStore.setState({ respawnPending: false }); assert.equal(isRearViewActive(false), true);
  useLoadingStore.setState({ isPlayerPhysicsFrozen: true }); assert.equal(isRearViewActive(false), false);
  useLoadingStore.setState({ isPlayerPhysicsFrozen: false, isTransitionComplete: false }); assert.equal(isRearViewActive(false), false);
  useLoadingStore.setState({ isTransitionComplete: true });
  useNetworkStore.setState({ roomId: 'room', connectionState: 'disconnected' }); assert.equal(isRearViewActive(false), false);
  useNetworkStore.setState({ connectionState: 'connected' }); assert.equal(isRearViewActive(false), true);
  usePlanetReturnStore.setState({ phase: 'covering' }); assert.equal(isRearViewActive(false), false);
  usePlanetReturnStore.setState({ phase: 'idle' });
  useSceneStore.setState({ currentScene: 'PLANET' }); assert.equal(isRearViewActive(false), false);
  const beforeVisibility = invalidations;
  visibility.dispatchEvent(new Event('visibilitychange')); assert.equal(invalidations, beforeVisibility + 1);
  const beforeUnrelated = invalidations;
  useLoadingStore.setState({ geometryProgress: 50 }); assert.equal(invalidations, beforeUnrelated);
} finally { stopInvalidation(); }
const beforeCleanup = invalidations;
useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
visibility.dispatchEvent(new Event('visibilitychange')); assert.equal(invalidations, beforeCleanup);
console.log('Rear view heading, planet up, vertical aim, eye collision, layout, throttling and renderer restoration passed.');
console.log('Rear view aim, hit flash, pause/resume invalidation and resource cleanup passed.');
