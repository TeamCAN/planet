import assert from 'node:assert/strict';
import { Group, Mesh, PointLight } from 'three';
import { prepareInvisiblePlayerReveal } from '../features/player/prepareInvisiblePlayerReveal';

const frames = new Map<number, FrameRequestCallback>();
let id = 0;
globalThis.requestAnimationFrame = callback => { frames.set(++id, callback); return id; };
globalThis.cancelAnimationFrame = frame => { frames.delete(frame); };
const tick = () => {
  const current = [...frames.values()]; frames.clear();
  current.forEach(callback => callback(performance.now()));
};
for (const stage of [0, 1, 2]) {
  const root = new Group(); root.visible = false;
  const dissolve = new Group(); dissolve.visible = false; root.add(dissolve);
  const mesh = new Mesh(); mesh.scale.set(2, 3, 4); mesh.userData.spawnWarmup = 'existing';
  const light = new PointLight(); dissolve.add(mesh, light);
  let ready = 0;
  const cancel = prepareInvisiblePlayerReveal(root, dissolve, () => ready++);
  for (let frame = 0; frame < stage; frame++) tick();
  cancel(); cancel(); tick(); tick();
  assert.equal(ready, stage === 2 ? 1 : 0, 'cancelled preparation never reports ready');
  assert.deepEqual(mesh.scale.toArray(), [2, 3, 4]);
  assert.equal(mesh.userData.spawnWarmup, 'existing');
  assert.equal(light.visible, true);
  assert.equal(root.visible, false);
  assert.equal(dissolve.visible, false);
  assert.equal(frames.size, 0);
}
console.log('Player reveal cancellation before/after scheduling and completion passed');
