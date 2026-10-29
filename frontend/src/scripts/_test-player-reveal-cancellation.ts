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

// Ember retains the player while resolving a new spawn. The root becomes visible
// before the two-frame material warmup finishes, and must stay visible afterward.
for (const resolveAfterFrame of [0, 1]) {
  const root = new Group(); root.visible = false;
  const dissolve = new Group(); dissolve.visible = false; root.add(dissolve);
  const mesh = new Mesh(); mesh.scale.set(2, 3, 4); dissolve.add(mesh);
  let ready = 0;
  let visible = false;
  const cancel = prepareInvisiblePlayerReveal(root, dissolve, () => ready++, () => visible);
  for (let frame = 0; frame < resolveAfterFrame; frame++) tick();
  visible = true;
  root.visible = true;
  for (let frame = resolveAfterFrame; frame < 2; frame++) tick();
  assert.equal(ready, 1);
  assert.equal(root.visible, true, 'completed respawn must not restore stale hidden visibility');
  assert.deepEqual(mesh.scale.toArray(), [2, 3, 4]);
  assert.equal(mesh.userData.spawnWarmup, undefined);
  cancel();
}
console.log('Player reveal preserves visibility when respawn resolves during warmup');

for (const stage of [0, 1, 2]) {
  for (const latestVisibility of [false, true]) {
    const root = new Group(); root.visible = !latestVisibility;
    const dissolve = new Group(); dissolve.visible = false; root.add(dissolve);
    const mesh = new Mesh(); mesh.scale.set(2, 3, 4);
    const light = new PointLight(); light.visible = false; dissolve.add(mesh, light);
    let visible = root.visible;
    let ready = 0;
    const cancel = prepareInvisiblePlayerReveal(root, dissolve, () => ready++, () => visible);
    visible = latestVisibility;
    for (let frame = 0; frame < stage; frame++) tick();
    cancel(); cancel(); tick(); tick();
    assert.equal(root.visible, latestVisibility, 'completion and cancellation use current spawn visibility');
    assert.equal(ready, stage === 2 ? 1 : 0);
    assert.deepEqual(mesh.scale.toArray(), [2, 3, 4]);
    assert.equal(mesh.userData.spawnWarmup, undefined);
    assert.equal(light.visible, false);
    assert.equal(frames.size, 0);
  }
}
console.log('Player reveal restores current visibility on completion and cancellation');
